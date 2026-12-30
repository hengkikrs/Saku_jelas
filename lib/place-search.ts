import { cleanRegion, distanceKm, labelFromAddress, regionFromAddress, type GeoPoint } from './geo';
import { BLUEPRINT_LIMITS, type TransactionItem } from './types';

/* Saran tempat saat mengetik nama. Daftarnya ada di public/tempat, dibuat oleh scripts/buat-tempat.py,
 * dan hanya potongan yang cocok yang diunduh. Ketikan pengguna tidak dikirim ke mana pun. */

const FOLDER = '/tempat/v1';
export const MIN_LETTERS = 3;
const SHOWN = 6;

export interface PlaceHit {
  name: string;
  /** "Gambir, Jakarta Pusat" */
  area: string;
  region: string;
  point: GeoPoint;
  /** Pernah dipakai di catatan pengguna sendiri */
  own?: boolean;
}

interface Row extends PlaceHit {
  weight: number;
}

/** Isi berkas: [nama, nomor wilayah, lat*1e4, lng*1e4, bobot] */
interface Shard {
  a: string[];
  t: [string, number, number, number, number][];
}
interface Index {
  /** Kata pertama tiap potongan, urut abjad */
  s: string[];
  /** Kata yang terlalu umum untuk dijadikan kunci */
  u: string[];
}

/** Sama dengan `words` di scripts/buat-tempat.py. */
export const wordsOf = (text: string): string[] =>
  text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) ?? [];

/** Potongan yang memuat kata berawalan `prefix`. */
export function shardsFor(starts: string[], prefix: string): number[] {
  let first = 0;
  while (first + 1 < starts.length && starts[first + 1] <= prefix) first++;
  const found = [first];
  for (let i = first + 1; i < starts.length && starts[i].startsWith(prefix); i++) found.push(i);
  return found;
}

/** Yang cocok dengan semua kata yang diketik, terbaik lebih dulu. Kata terakhir boleh belum selesai. */
export function rankPlaces(rows: Row[], text: string, near: GeoPoint, limit = SHOWN): PlaceHit[] {
  const asked = wordsOf(text);
  if (!asked.length) return [];
  const phrase = asked.join(' ');
  const scored: { row: Row; score: number }[] = [];
  for (const row of rows) {
    const name = wordsOf(row.name);
    const area = wordsOf(row.area);
    let score = 0;
    let inName = 0;
    for (const word of asked) {
      if (name.includes(word)) score += 1.2;
      else if (name.some((w) => w.startsWith(word))) score += 0.7;
      else if (area.some((w) => w.startsWith(word))) {
        score += 0.6;
        inName--;
      } else {
        score = -1;
        break;
      }
      inName++;
    }
    if (score < 0 || inName + asked.length <= 0) continue;
    const full = name.join(' ');
    if (full === phrase) score += 4;
    else if (full.startsWith(`${phrase} `)) score += 2;
    else if (full.startsWith(phrase)) score += 1.5;
    score -= Math.max(0, name.length - asked.length) * 0.25;
    score += row.weight / 4 + (row.own ? 3 : 0);
    // Yang dekat didahulukan, tetapi tempat terkenal di kota lain tetap terlihat
    score -= Math.min(3, Math.log10(1 + distanceKm(row.point, near)));
    scored.push({ row, score });
  }
  scored.sort((a, b) => b.score - a.score || a.row.name.localeCompare(b.row.name));

  const seen: Row[] = [];
  for (const { row } of scored) {
    const same = seen.some(
      (s) => wordsOf(s.name).join() === wordsOf(row.name).join() && (s.area === row.area || distanceKm(s.point, row.point) < 0.5)
    );
    if (!same) seen.push(row);
    if (seen.length === limit) break;
  }
  return seen.map(({ name, area, region, point, own }) => ({ name, area, region, point, ...(own ? { own } : {}) }));
}

const files = new Map<string, Promise<unknown>>();
/** Tiap berkas diunduh sekali; yang gagal boleh dicoba lagi. */
function load<T>(name: string): Promise<T> {
  let file = files.get(name);
  if (!file) {
    file = fetch(`${FOLDER}/${name}.json`, { signal: AbortSignal.timeout(15_000) }).then((res) => {
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    });
    file.catch(() => files.delete(name));
    files.set(name, file);
  }
  return file as Promise<T>;
}

/** Diunduh saat kolomnya disentuh supaya saran pertama tidak terlambat. */
export const warmPlaces = () => void load<Index>('indeks').catch(() => {});

function rowsIn({ a, t }: Shard): Row[] {
  return t.map(([name, at, lat, lng, weight]) => ({
    name,
    area: a[at],
    region: cleanRegion(a[at].split(', ').at(-1) ?? ''),
    point: { lat: lat / 1e4, lng: lng / 1e4 },
    weight,
  }));
}

/** Saran dari daftar di aplikasi dan dari tempat yang pernah dicatat. Melempar bila daftarnya gagal diunduh. */
export async function suggestPlaces(text: string, near: GeoPoint, own: PlaceHit[] = []): Promise<PlaceHit[]> {
  const mine = own.map((p) => ({ ...p, own: true, weight: 6 }));
  const asked = wordsOf(text);
  if (asked.join('').length < MIN_LETTERS) return [];
  const { s, u } = await load<Index>('indeks');
  // Kata paling panjang yang tidak umum paling cepat menyaring; nama yang umum semua dicari apa adanya
  const keys = asked.filter((w) => w.length > 1 && !u.includes(w)).sort((a, b) => b.length - a.length).slice(0, 2);
  const names = new Set((keys.length ? keys : asked.slice(-1)).flatMap((w) => shardsFor(s, w).slice(0, 3)));
  // "Indomaret Tebet": Tebet bisa hanya wilayahnya, jadi nama tokonya ikut dicari
  if (asked.length > 1) for (const w of asked) if (u.includes(w) && w.length > 3) for (const n of shardsFor(s, w).slice(0, 1)) names.add(n);
  const rows = (await Promise.all([...names].map((n) => load<Shard>(String(n))))).flatMap(rowsIn);
  return rankPlaces([...mine, ...rows], text, near);
}

let nextSearch = 0;
/** Pencarian lengkap di OpenStreetMap, satu permintaan tiap kali tombolnya ditekan sesuai aturan pemakaiannya. */
export async function searchPlaces(text: string, near: GeoPoint, signal: AbortSignal): Promise<PlaceHit[]> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    q: text.trim().slice(0, 120),
    limit: String(SHOWN),
    addressdetails: '1',
    'accept-language': 'id',
    viewbox: [near.lng - 0.4, near.lat + 0.4, near.lng + 0.4, near.lat - 0.4].map((v) => v.toFixed(3)).join(),
  });
  // Paling banyak satu permintaan per detik
  const wait = nextSearch - Date.now();
  nextSearch = Math.max(Date.now(), nextSearch) + 1100;
  if (wait > 0) await new Promise((done) => setTimeout(done, wait));
  signal.throwIfAborted();
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  });
  if (!res.ok) throw new Error(String(res.status));
  const hits = (await res.json()) as { lat: string; lon: string; name?: string; display_name?: string; address?: Record<string, string> }[];
  return hits.flatMap((hit) => {
    const point = { lat: Number(hit.lat), lng: Number(hit.lon) };
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return [];
    const address = hit.address ?? {};
    const name = hit.name || labelFromAddress(address).split(', ')[0] || (hit.display_name ?? '').split(', ')[0];
    const area = labelFromAddress(address, name).split(', ').slice(1).join(', ');
    return name ? [{ name, area, region: regionFromAddress(address), point }] : [];
  });
}

/** Tulisan untuk kolom Detail lokasi. */
export const placeLabel = ({ name, area }: PlaceHit) =>
  [name, ...area.split(', ').filter((a) => a && !name.toLowerCase().includes(a.toLowerCase()))].join(', ').slice(0, BLUEPRINT_LIMITS.locationMax);

/** Tempat bertitik yang pernah dicatat, terbaru lebih dulu. */
export function ownPlaces(transactions: TransactionItem[]): PlaceHit[] {
  const found = new Map<string, PlaceHit>();
  for (const { location, lat, lng, region } of transactions) {
    if (!location || lat === undefined || lng === undefined || found.has(location)) continue;
    const [name, ...area] = location.split(', ');
    found.set(location, { name, area: area.join(', '), region: region ?? '', point: { lat, lng } });
  }
  return [...found.values()];
}
