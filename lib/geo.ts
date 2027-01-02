import {
  BLUEPRINT_LIMITS,
  ONLINE_REGION,
  type District,
  type OwnCategory,
  type TransactionItem,
  type TransactionType,
} from './types';

export interface GeoPoint {
  lat: number;
  lng: number;
}

/* ---------- Menyimpan titik GPS ----------
 * Aturan Firestore yang sudah terpasang menolak kolom baru pada transaksi, jadi
 * titik, wilayah, akun, dan kategori buatan pengguna dititipkan di ujung kolom `location` lalu dipisahkan
 * lagi saat dibaca.
 */
const GPS_TAG = /\s*\[gps:(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)\]$/;
const REGION_TAG = /\s*\[wil:([^\]]{1,40})\]$/;
const ACCOUNT_TAG = /\s*\[akun:([a-zA-Z0-9_-]{1,24})\]$/;
const CATEGORY_TAG = /\s*\[kat:(k[a-z0-9]{4,11})\]$/;
export const REGION_MAX = 40;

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

export function encodeLocation(
  location: string,
  lat?: number,
  lng?: number,
  region?: string,
  accountId?: string,
  category?: OwnCategory
): string {
  const text = [GPS_TAG, REGION_TAG, ACCOUNT_TAG, CATEGORY_TAG].reduce((t, tag) => t.replace(tag, ''), location).trim();
  const tags = [
    category ? `[kat:${category}]` : '',
    accountId ? `[akun:${accountId}]` : '',
    region ? `[wil:${cleanRegion(region)}]` : '',
    isValidPoint(lat, lng) ? `[gps:${lat!.toFixed(5)},${lng!.toFixed(5)}]` : '',
  ]
    .filter(Boolean)
    .join(' ');
  if (!tags) return text.slice(0, BLUEPRINT_LIMITS.locationMax);
  return `${text.slice(0, BLUEPRINT_LIMITS.locationMax - tags.length - 1)} ${tags}`.trim();
}

export function decodeLocation(
  raw: string
): Pick<TransactionItem, 'location' | 'lat' | 'lng' | 'region' | 'accountId'> & { category?: OwnCategory } {
  let rest = raw;
  const take = (tag: RegExp) => {
    const found = tag.exec(rest);
    if (found) rest = rest.slice(0, found.index).trim();
    return found;
  };
  const gps = take(GPS_TAG);
  const region = take(REGION_TAG);
  const account = take(ACCOUNT_TAG);
  const category = take(CATEGORY_TAG);
  const lat = Number(gps?.[1]);
  const lng = Number(gps?.[2]);
  return {
    location: rest,
    ...(region ? { region: region[1] } : {}),
    ...(account ? { accountId: account[1] } : {}),
    ...(category ? { category: category[1] as OwnCategory } : {}),
    ...(gps && isValidPoint(lat, lng) ? { lat, lng } : {}),
  };
}

const ADDRESS_TAG = /\s*\[lokasi:([^\]]{1,160})\]$/;
const plain = (text: string) => text.replaceAll('[', '(').replaceAll(']', ')');

/** Alamat yang tidak muat di kolom lokasi bersama titipan lain ditulis utuh di ujung catatan, selama masih muat. */
export function encodeNotes(notes: string, location: string, column: string): string {
  if (plain(location.trim()) === plain(decodeLocation(column).location)) return notes;
  const all = `${notes} [lokasi:${plain(location.trim())}]`.trim();
  return all.length <= BLUEPRINT_LIMITS.notesMax ? all : notes;
}

/** Alamat yang kemudian diganti lewat versi lama aplikasi lebih baru daripada titipannya, jadi titipannya dibuang. */
export function decodeNotes(raw: string, location: string): Pick<TransactionItem, 'notes' | 'location'> {
  const full = ADDRESS_TAG.exec(raw);
  if (!full) return { notes: raw, location };
  return { notes: raw.slice(0, full.index).trim(), location: location && full[1].startsWith(plain(location)) ? full[1] : location };
}

/* ---------- Wilayah dari lokasi yang diisi ---------- */

export const NO_REGION = 'Tanpa wilayah';

/** "Kota Bandung" dan "Kabupaten Bandung" sama-sama ditulis "Bandung". */
export function cleanRegion(value: string): string {
  return value
    .replace(/[[\]]|\b\d{5}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(kota administrasi|kota|kabupaten|kab\.)\s+(?=\S)/i, '')
    .slice(0, REGION_MAX)
    .trim();
}

/**
 * Nama daerah untuk filter dan peta. Catatan lama belum punya `region`, jadi
 * daerahnya dibaca dari wilayah lama atau bagian terakhir alamatnya.
 */
export function regionOf(tx: Pick<TransactionItem, 'district' | 'location' | 'region'>): string {
  if (tx.district === ONLINE_REGION) return ONLINE_REGION;
  if (tx.region) return tx.region;
  if (/depok|margonda/i.test(tx.location) && tx.district === 'Bekasi & Depok') return 'Depok';
  if (/bekasi/i.test(tx.location) && tx.district === 'Bekasi & Depok') return 'Bekasi';
  if (/tangerang/i.test(tx.location) && tx.district === 'Tangerang & BSD') return 'Tangerang';
  if (tx.district !== 'Lainnya') return tx.district;
  const last = cleanRegion(tx.location.split(',').pop() ?? '');
  return last && !/\d|^(jl|jalan)\b/i.test(last) ? last : NO_REGION;
}

/** Wilayah yang benar-benar pernah diisi, tersering lebih dulu, lalu Online & Digital. */
export function listRegions(transactions: TransactionItem[]): string[] {
  const count = new Map<string, number>();
  for (const t of transactions) {
    const region = regionOf(t);
    if (region !== ONLINE_REGION) count.set(region, (count.get(region) ?? 0) + 1);
  }
  const rank = (name: string) => (name === NO_REGION ? -1 : count.get(name)!);
  return [...[...count.keys()].sort((a, b) => rank(b) - rank(a) || a.localeCompare(b)), ONLINE_REGION];
}

/** Padanan wilayah di daftar tetap yang diterima aturan Firestore. */
export function districtOfRegion(region: string): District {
  return districtFromAddress({ city: region });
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

/** Kota yang berbagi satu wilayah lama atau berada di luar daftar lama. */
const REGION_CENTER: Record<string, [number, number]> = {
  Jakarta: [-6.1754, 106.8272],
  Depok: [-6.4025, 106.7942],
  Bekasi: [-6.2383, 106.9756],
  Tangerang: [-6.1783, 106.6319],
  'Tangerang Selatan': [-6.2886, 106.7179],
  Bogor: [-6.595, 106.8166],
  Yogyakarta: [-7.7956, 110.3695],
  Sleman: [-7.7161, 110.3554],
  Semarang: [-6.9932, 110.4203],
  Surakarta: [-7.5755, 110.8243],
  Malang: [-7.9666, 112.6326],
  Denpasar: [-8.6705, 115.2126],
  Medan: [3.5952, 98.6722],
  Palembang: [-2.9761, 104.7754],
  Makassar: [-5.1477, 119.4327],
};

export interface ResolvedPoint extends GeoPoint {
  /** true bila hanya titik tengah wilayah, bukan GPS atau alamat yang dikenal */
  approx: boolean;
}

export function resolvePoint(
  tx: Pick<TransactionItem, 'lat' | 'lng' | 'location' | 'district' | 'region'>
): ResolvedPoint | null {
  if (isValidPoint(tx.lat, tx.lng)) return { lat: tx.lat!, lng: tx.lng!, approx: false };
  if (tx.district === ONLINE_REGION) return null;
  const known = KNOWN_PLACES[tx.location];
  if (known) return { lat: known[0], lng: known[1], approx: false };
  const center = (tx.region && REGION_CENTER[tx.region]) || DISTRICT_CENTER[tx.district];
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
  type: TransactionType;
  merchant: string;
  category: TransactionItem['category'];
  amount: number;
  count: number;
  txIds: string[];
}

/** Satu penanda per toko per titik, terpisah untuk uang masuk dan keluar. Urut dari yang terbesar. */
export function computeMapPlaces(transactions: TransactionItem[]): {
  places: MapPlace[];
  unmapped: TransactionItem[];
} {
  const map = new Map<string, MapPlace>();
  const unmapped: TransactionItem[] = [];
  for (const t of transactions) {
    const point = resolvePoint(t);
    if (!point) {
      unmapped.push(t);
      continue;
    }
    // Tiga desimal kira-kira 110 m: cukup untuk menyatukan toko yang sama walau GPS bergeser
    const key = `${t.type === 'income' ? '+' : ''}${t.merchant.toLowerCase()}@${point.lat.toFixed(3)},${point.lng.toFixed(3)}`;
    const place = map.get(key);
    if (place) {
      place.amount += t.amount;
      place.count += 1;
      place.txIds.push(t.id);
    } else {
      map.set(key, {
        ...point,
        key,
        type: t.type,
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
  type: TransactionType;
  name: string;
  amount: number;
  count: number;
  /** 0..1 terhadap zona terbesar */
  intensity: number;
  /** persen dari seluruh uang sejenis (masuk atau keluar) yang ada di peta */
  share: number;
  places: MapPlace[];
  txIds: string[];
}

/** Menggabungkan tempat sejenis yang berdekatan menjadi zona, dimulai dari tempat terbesar. */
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
        type: group[0].type,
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
  region: string;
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

/** Kota atau kabupaten; di Jakarta dipakai kota administrasinya. */
export function regionFromAddress(address: NominatimAddress): string {
  const jakarta = [address.city, address.city_district, address.county].find((v) =>
    /^(kota administrasi )?jakarta (selatan|pusat|barat|timur|utara)$/i.test(v ?? '')
  );
  return cleanRegion(
    jakarta || address.city || address.county || address.town || address.municipality || address.state || ''
  );
}

export function labelFromAddress(address: NominatimAddress, name = ''): string {
  const spot = name || address.amenity || address.shop || address.building || address.road || '';
  const area = address.suburb || address.village || address.neighbourhood || address.city_district || '';
  return [...new Set([spot, area, regionFromAddress(address)].filter(Boolean))].join(', ');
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
    const url = `https://nominatim.openstreetmap.org/reverse?${params}`;
    // Layanan gratis ini kadang sibuk atau lambat: tunggu 6 detik, lalu coba sekali lagi
    const ask = () =>
      fetch(url, { signal: AbortSignal.any([AbortSignal.timeout(6000), ...(signal ? [signal] : [])]) });
    let res = await ask().catch(() => null);
    if (!res?.ok) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      if (signal?.aborted) return null;
      res = await ask();
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { name?: string; address?: NominatimAddress };
    if (!data.address) return null;
    const label = labelFromAddress(data.address, data.name).slice(0, 120);
    return label ? { label, region: regionFromAddress(data.address) } : null;
  } catch {
    return null;
  }
}
