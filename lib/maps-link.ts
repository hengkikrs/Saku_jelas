import { isValidPoint, regionFromAddress, type GeoPoint } from './geo';

/* Membaca tempat dari tautan Google Maps dan koordinat yang disalin pengguna. */

export interface MapsPlace {
  /** Titik persis dari tautannya; null bila tautannya hanya memuat nama dan alamat */
  point: GeoPoint | null;
  /** Nama tempat, tanpa alamat */
  name: string;
  /** Nama dan alamat apa adanya, untuk dicari di OpenStreetMap */
  address: string;
}

const NUMBER = String.raw`[-+]?\d{1,3}(?:\.\d+)?`;
const PAIR = new RegExp(`^\\s*(${NUMBER})\\s*,\\s*(${NUMBER})\\s*$`);

const toPoint = (lat: number, lng: number): GeoPoint | null => (isValidPoint(lat, lng) ? { lat, lng } : null);

/* ---------- Lat, long ---------- */

const NEGATIVE = /^(s|ls|lintang selatan|w|bb|bujur barat)$/i;

/** Derajat, menit, detik seperti yang ditampilkan Google Maps: 6°54'52.5"S 107°36'32.4"E */
function fromDegrees(text: string): GeoPoint | null {
  const parts = [
    ...text.matchAll(
      /([-+]?\d{1,3}(?:[.,]\d+)?)\s*°\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*['′’]\s*)?(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:["″”]|'')\s*)?(LS|LU|BT|BB|[NSEWUTB])?/gi
    ),
  ];
  if (parts.length !== 2) return null;
  const [lat, lng] = parts.map(([, deg, min = '0', sec = '0', side = '']) => {
    const [d, m, s] = [deg, min, sec].map((v) => Number(v.replace(',', '.')));
    const size = Math.abs(d) + m / 60 + s / 3600;
    return d < 0 || NEGATIVE.test(side) ? -size : size;
  });
  return toPoint(lat, lng);
}

/**
 * "-6.91457, 107.609", "-6,91457; 107,609", "6.9° LS 107.6° BT", dan sejenisnya.
 * Angka yang terbalik dibetulkan bila jelas (lintang tidak pernah lebih dari 90).
 */
export function parseLatLng(input: string): GeoPoint | null {
  const text = input.replace(/[−–—]/g, '-').replace(/[()[\]]/g, ' ').trim();
  if (text.includes('°')) return fromDegrees(text);
  // Koma desimal: dua angka berkoma, dipisah titik koma, spasi, atau koma lain
  const comma = /^([-+]?\d{1,3}),(\d{2,})\s*[;,\s]\s*([-+]?\d{1,3}),(\d{2,})$/.exec(text);
  const pair = comma
    ? [`${comma[1]}.${comma[2]}`, `${comma[3]}.${comma[4]}`]
    : /^([-+]?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*([-+]?\d{1,3}(?:\.\d+)?)$/.exec(text)?.slice(1);
  if (!pair) return null;
  const [a, b] = pair.map(Number);
  return Math.abs(a) > 90 && Math.abs(b) <= 90 ? toPoint(b, a) : toPoint(a, b);
}

export const formatLatLng = ({ lat, lng }: GeoPoint) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

/* ---------- Tautan ---------- */

const isGoogleHost = (host: string) => /^(?:(?:www|maps)\.)?google\.(?:com?\.)?[a-z]{2,3}$/.test(host);

/** Tautan pendek dari tombol Bagikan; tujuannya hanya diketahui setelah dibuka. */
export function isShortMapsLink(url: URL): boolean {
  return url.host === 'maps.app.goo.gl' || (url.host === 'goo.gl' && url.pathname.startsWith('/maps/'));
}

export const isMapsUrl = (url: URL) =>
  url.protocol === 'https:' || url.protocol === 'http:'
    ? isShortMapsLink(url) ||
      (isGoogleHost(url.host) && (url.host.startsWith('maps.') || url.pathname.startsWith('/maps')))
    : false;

/** Tautan Google Maps pertama di teks; aplikasi HP sering menyalin nama tempat bersama tautannya. */
export function findMapsUrl(text: string): URL | null {
  for (const [raw] of text.matchAll(/https?:\/\/[^\s<>"]+|(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.|maps\.)?google\.[a-z.]+\/maps)[^\s<>"]*/gi)) {
    try {
      const url = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`);
      if (isMapsUrl(url)) return url;
    } catch {
      // bukan alamat yang utuh
    }
  }
  return null;
}

const decode = (value: string) => {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' ')).trim();
  } catch {
    return value.replace(/\+/g, ' ').trim();
  }
};

/** Isi tautan panjang; null bila tautannya bukan sebuah tempat (rute kosong, profil, dan lainnya). */
export function readMapsUrl(url: URL): MapsPlace | null {
  // Dari Eropa, Google menyisipkan halaman persetujuan di depan tujuan aslinya
  const next = url.searchParams.get('continue');
  if (next && URL.canParse(next) && isMapsUrl(new URL(next))) return readMapsUrl(new URL(next));

  const path = url.pathname + url.hash;
  // Pin tempatnya (!3d!4d) lebih tepat daripada tengah layar (@). Pada rute, tujuannya yang terakhir.
  const pin = [...path.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)].at(-1);
  const steps = /^\/maps\/(place|search|dir)\/(.+)$/.exec(url.pathname);
  const written = steps?.[2].split('/').filter((s) => s && !/^(@|data=|am=)/.test(s)) ?? [];
  const label = decode((steps?.[1] === 'dir' ? written.at(-1) : written[0]) ?? '');
  const asked = ['query', 'q', 'destination', 'daddr', 'll', 'center']
    .map((key) => url.searchParams.get(key)?.trim().replace(/^loc:/, ''))
    .find(Boolean);
  const text = label || asked || '';

  const spot = pin
    ? toPoint(Number(pin[1]), Number(pin[2]))
    : ([label, asked].map((v) => PAIR.exec(v ?? '')).find(Boolean)?.slice(1).map(Number) ?? null);
  const point = Array.isArray(spot) ? toPoint(spot[0], spot[1]) : spot;
  const address = PAIR.test(text) || text.includes('°') ? '' : text;
  if (point || address) return { point, address, name: address.split(',')[0].trim() };

  // Hanya posisi layar, misalnya tautan yang disalin saat menggeser peta
  const view = new RegExp(`@(${NUMBER}),(${NUMBER})`).exec(path);
  const seen = view && toPoint(Number(view[1]), Number(view[2]));
  return seen ? { point: seen, address: '', name: '' } : null;
}

/* ---------- Mencari titik dari nama dan alamat ---------- */

export type Precision = 'place' | 'street' | 'area';

const CITY = /^(?:kota(?: administrasi)?|kabupaten|kab\.?|city of)\s+(.+)$/i;
const DISTRICT = /^(?:kec(?:amatan|\.)?)\s*(.+)$/i;
const STREET = /^(?:jl\.?|jalan|jln\.?|gg\.?|gang)\s+/i;

/** Urutan pencarian: nama tempatnya, jalannya, lalu kecamatannya. Paling banyak tiga. */
export function searchSteps(address: string): { query: string; precision: Precision }[] {
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return [];
  const city = parts.map((p) => CITY.exec(p)?.[1]).find(Boolean) ?? '';
  const district = parts.map((p) => DISTRICT.exec(p)?.[1]).find(Boolean) ?? '';
  const street = parts.find((p) => STREET.test(p))?.replace(/\s*\b(?:no|nomor|kav|blok)\b.*$/i, '').trim() ?? '';
  // Alamat luar negeri tidak memakai "Kota" atau "Kec.", jadi pakai bagian akhirnya
  const area = city || parts.slice(1).slice(-2).join(', ');
  const join = (...list: string[]) => list.filter(Boolean).join(', ');
  const steps: { query: string; precision: Precision }[] = [];
  const add = (query: string, precision: Precision) => {
    if (query && !steps.some((s) => s.query === query)) steps.push({ query, precision });
  };
  if (!STREET.test(parts[0])) add(join(parts[0], area), 'place');
  if (street) add(join(street, area), 'street');
  else if (!city && parts.length > 2) add(join(...parts.slice(1)), 'street');
  if (district || (city && !street)) add(join(district, area), 'area');
  return steps;
}

export interface FoundPlace {
  point: GeoPoint;
  precision: Precision;
  region: string;
}

/** Mencari di OpenStreetMap, satu permintaan per detik sesuai aturan pemakaiannya. */
export async function searchAddress(address: string, signal: AbortSignal): Promise<FoundPlace | null> {
  for (const [i, { query, precision }] of searchSteps(address).entries()) {
    if (i) await new Promise((resolve) => setTimeout(resolve, 1100));
    if (signal.aborted) return null;
    const params = new URLSearchParams({
      format: 'jsonv2',
      q: query,
      limit: '1',
      addressdetails: '1',
      'accept-language': 'id',
    });
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      });
      if (!res.ok) continue;
      const [hit] = (await res.json()) as { lat: string; lon: string; address?: Record<string, string> }[];
      const point = hit && toPoint(Number(hit.lat), Number(hit.lon));
      if (point) return { point, precision, region: regionFromAddress(hit.address ?? {}) };
    } catch {
      // layanan gratis ini kadang sibuk: lanjut ke pencarian berikutnya
    }
  }
  return null;
}
