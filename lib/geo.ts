import { BLUEPRINT_LIMITS, type District, type TransactionItem } from './types';

export interface GeoPoint {
  lat: number;
  lng: number;
}

/* ---------- Menyimpan titik GPS ----------
 * Aturan Firestore yang sudah terpasang menolak kolom baru pada transaksi, jadi
 * titiknya dititipkan di ujung kolom `location` dan dipisahkan lagi saat dibaca.
 */
const GPS_TAG = /\s*\[gps:(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)\]$/;

export function isValidPoint(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

export function encodeLocation(location: string, lat?: number, lng?: number): string {
  const text = location.replace(GPS_TAG, '').trim();
  if (!isValidPoint(lat, lng)) return text.slice(0, BLUEPRINT_LIMITS.locationMax);
  const tag = `[gps:${lat!.toFixed(5)},${lng!.toFixed(5)}]`;
  return `${text.slice(0, BLUEPRINT_LIMITS.locationMax - tag.length - 1)} ${tag}`.trim();
}

export function decodeLocation(raw: string): { location: string; lat?: number; lng?: number } {
  const match = GPS_TAG.exec(raw);
  if (!match) return { location: raw };
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  const location = raw.slice(0, match.index).trim();
  return isValidPoint(lat, lng) ? { location, lat, lng } : { location };
}

/* ---------- Titik untuk catatan tanpa GPS ---------- */

/** Titik OpenStreetMap untuk lokasi pada data contoh. */
const KNOWN_PLACES: Record<string, [number, number]> = {
  'Sudirman, Jakarta Pusat': [-6.21473, 106.81804],
  'Pancoran, Jakarta Selatan': [-6.25737, 106.85162],
  'Jl. Kemang Raya No. 42, Kemang': [-6.26222, 106.81586],
  'Kemang Raya, Jakarta Selatan': [-6.26222, 106.81586],
  'Senopati, Jakarta Selatan': [-6.23142, 106.80957],
  'Kemang Timur, Jakarta Selatan': [-6.26651, 106.82387],
  'Blok M Plaza, Jakarta Selatan': [-6.24431, 106.79764],
  'Blok M, Jakarta Selatan': [-6.24371, 106.80177],
  'Pondok Indah, Jakarta Selatan': [-6.26533, 106.78466],
  'Tebet Raya, Jakarta Selatan': [-6.22923, 106.85384],
  'Setiabudi, Jakarta Selatan': [-6.20733, 106.82561],
  'Cipete, Jakarta Selatan': [-6.27172, 106.80492],
  'Jl. Sabang No. 18, Menteng': [-6.19042, 106.82516],
  'Jl. Sabang, Jakarta Pusat': [-6.18279, 106.83187],
  'Thamrin, Jakarta Pusat': [-6.1943, 106.82323],
  'Grand Indonesia, Jakarta Pusat': [-6.19576, 106.82145],
  'Senayan, Jakarta Pusat': [-6.21861, 106.80217],
  'Grogol, Jakarta Barat': [-6.16212, 106.78911],
  'Pantai Indah Kapuk, Jakarta Utara': [-6.10892, 106.73925],
  'Kelapa Gading, Jakarta Utara': [-6.1574, 106.90837],
  'Rawamangun, Jakarta Timur': [-6.19593, 106.88472],
  'Halim – Padalarang': [-6.24595, 106.88431],
  'BSD City, Tangerang': [-6.27469, 106.65797],
  'Jl. Margonda, Depok': [-6.38645, 106.8284],
  'Jl. Braga, Bandung': [-6.91457, 107.609],
  'Gubeng, Surabaya': [-7.27929, 112.75666],
};

/** Titik tengah wilayah. Transaksi daring dan "Lainnya" memang tidak punya tempat di peta. */
const DISTRICT_CENTER: Partial<Record<District, [number, number]>> = {
  'Jakarta Selatan': [-6.2615, 106.8106],
  'Jakarta Pusat': [-6.1818, 106.8223],
  'Jakarta Barat': [-6.1683, 106.7589],
  'Jakarta Timur': [-6.225, 106.9004],
  'Jakarta Utara': [-6.1384, 106.8645],
  'Tangerang & BSD': [-6.2886, 106.7179],
  'Bekasi & Depok': [-6.2383, 106.9756],
  Bandung: [-6.9175, 107.6191],
  Surabaya: [-7.2575, 112.7521],
};

export interface ResolvedPoint extends GeoPoint {
  /** true bila hanya titik tengah wilayah, bukan GPS atau alamat yang dikenal */
  approx: boolean;
}

export function resolvePoint(
  tx: Pick<TransactionItem, 'lat' | 'lng' | 'location' | 'district'>
): ResolvedPoint | null {
  if (isValidPoint(tx.lat, tx.lng)) return { lat: tx.lat!, lng: tx.lng!, approx: false };
  if (tx.district === 'Online & Digital') return null;
  const known = KNOWN_PLACES[tx.location];
  if (known) return { lat: known[0], lng: known[1], approx: false };
  const center = DISTRICT_CENTER[tx.district];
  return center ? { lat: center[0], lng: center[1], approx: true } : null;
}

export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/* ---------- Tempat dan zona di peta ---------- */

export interface MapPlace extends ResolvedPoint {
  key: string;
  merchant: string;
  category: TransactionItem['category'];
  amount: number;
  count: number;
  txIds: string[];
}

/** Satu penanda per toko per titik, hanya untuk pengeluaran. Urut dari yang terbesar. */
export function computeMapPlaces(transactions: TransactionItem[]): {
  places: MapPlace[];
  unmapped: TransactionItem[];
} {
  const map = new Map<string, MapPlace>();
  const unmapped: TransactionItem[] = [];
  for (const t of transactions) {
    if (t.type !== 'expense') continue;
    const point = resolvePoint(t);
    if (!point) {
      unmapped.push(t);
      continue;
    }
    // Tiga desimal kira-kira 110 m: cukup untuk menyatukan toko yang sama walau GPS bergeser
    const key = `${t.merchant.toLowerCase()}@${point.lat.toFixed(3)},${point.lng.toFixed(3)}`;
    const place = map.get(key);
    if (place) {
      place.amount += t.amount;
      place.count += 1;
      place.txIds.push(t.id);
    } else {
      map.set(key, {
        ...point,
        key,
        merchant: t.merchant,
        category: t.category,
        amount: t.amount,
        count: 1,
        txIds: [t.id],
      });
    }
  }
  return { places: [...map.values()].sort((a, b) => b.amount - a.amount), unmapped };
}

export interface MapZone extends GeoPoint {
  name: string;
  amount: number;
  count: number;
  /** 0..1 terhadap zona terbesar */
  intensity: number;
  /** persen dari seluruh pengeluaran yang ada di peta */
  share: number;
  places: MapPlace[];
  txIds: string[];
}

/** Menggabungkan tempat yang berdekatan menjadi zona, dimulai dari tempat terbesar. */
export function computeMapZones(places: MapPlace[], radiusKm = 1.6): MapZone[] {
  const total = places.reduce((sum, p) => sum + p.amount, 0);
  const groups: MapPlace[][] = [];
  for (const place of places) {
    const near = groups.find((g) => distanceKm(g[0], place) <= radiusKm);
    if (near) near.push(place);
    else groups.push([place]);
  }
  const zones = groups
    .map((group) => {
      const amount = group.reduce((sum, p) => sum + p.amount, 0);
      const weigh = (pick: (p: MapPlace) => number) =>
        group.reduce((sum, p) => sum + pick(p) * p.amount, 0) / amount;
      return {
        name: group[0].merchant,
        lat: weigh((p) => p.lat),
        lng: weigh((p) => p.lng),
        amount,
        count: group.reduce((sum, p) => sum + p.count, 0),
        intensity: 0,
        share: total > 0 ? Math.round((amount / total) * 100) : 0,
        places: group,
        txIds: group.flatMap((p) => p.txIds),
      };
    })
    .sort((a, b) => b.amount - a.amount);
  const max = zones[0]?.amount ?? 0;
  return zones.map((z) => ({ ...z, intensity: max > 0 ? z.amount / max : 0 }));
}

/** Tempat di kota yang sama dengan zona terpanas, untuk tampilan awal peta. */
export function nearbyPlaces(places: MapPlace[], zone: MapZone | undefined, km = 18): MapPlace[] {
  return zone ? places.filter((p) => distanceKm(p, zone) <= km) : places;
}

/* ---------- Nama tempat dari OpenStreetMap (Nominatim) ---------- */

export interface PlaceName {
  label: string;
  district: District;
}

interface NominatimAddress {
  [key: string]: string | undefined;
}

export function districtFromAddress(address: NominatimAddress): District {
  // Hanya nama kota/kabupaten: nama jalan atau provinsi (misalnya Riau) bisa menyesatkan
  const area = [address.city, address.municipality, address.county, address.town, address.city_district]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (area.includes('jakarta selatan')) return 'Jakarta Selatan';
  if (area.includes('jakarta pusat')) return 'Jakarta Pusat';
  if (area.includes('jakarta barat')) return 'Jakarta Barat';
  if (area.includes('jakarta timur')) return 'Jakarta Timur';
  if (area.includes('jakarta utara')) return 'Jakarta Utara';
  if (area.includes('tangerang')) return 'Tangerang & BSD';
  if (area.includes('bekasi') || area.includes('depok')) return 'Bekasi & Depok';
  if (area.includes('bandung')) return 'Bandung';
  if (area.includes('surabaya')) return 'Surabaya';
  return 'Lainnya';
}

export function labelFromAddress(address: NominatimAddress, name = ''): string {
  const spot = name || address.amenity || address.shop || address.building || address.road || '';
  const area = address.suburb || address.village || address.neighbourhood || address.city_district || '';
  const city = address.city || address.town || address.county || address.state || '';
  return [...new Set([spot, area, city].filter(Boolean))].join(', ');
}

/** Satu permintaan per tindakan pengguna, sesuai aturan pemakaian Nominatim. */
export async function describePoint(point: GeoPoint, signal?: AbortSignal): Promise<PlaceName | null> {
  try {
    const params = new URLSearchParams({
      format: 'jsonv2',
      lat: point.lat.toFixed(5),
      lon: point.lng.toFixed(5),
      zoom: '18',
      'accept-language': 'id',
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, { signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { name?: string; address?: NominatimAddress };
    if (!data.address) return null;
    const label = labelFromAddress(data.address, data.name).slice(0, 120);
    return label ? { label, district: districtFromAddress(data.address) } : null;
  } catch {
    return null;
  }
}
