import { cleanRegion, distanceKm, labelFromAddress, regionFromAddress, type GeoPoint } from './geo';
import { BLUEPRINT_LIMITS, type TransactionItem } from './types';

/* Saran tempat saat mengetik nama. Daftarnya ada di public/tempat, dibuat oleh scripts/buat-tempat.py,
 * dan hanya potongan yang cocok yang diunduh. Ketikan pengguna tidak dikirim ke mana pun. */

const FOLDER = '/tempat/v2';
export const MIN_LETTERS = 3;
const SHOWN = 6;
const KEPT = 40;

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
  /** Kata pada nama dan wilayahnya, dihitung sekali saat berkasnya dibaca */
  words?: string[];
  areaWords?: string[];
}

/** Isi berkas: [nama, nomor wilayah, lat*1e4, lng*1e4, bobot] */
interface Shard {
  a: string[];
  t: [string, number, number, number, number][];
}
/** [selatan, barat, utara, timur, nomor berkas], batasnya dikali 100 */
type Cell = [number, number, number, number, number];
interface Index {
  /** Kata pertama tiap potongan, urut abjad */
  s: string[];
  /** Kata yang dipakai ribuan tempat: berkas berisi yang paling dikenal, lalu semuanya menurut letak */
  b: Record<string, [number, ...Cell[]]>;
  /** Kata yang tidak dijadikan kunci */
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
  const rate = (row: Row, slack: number): number | null => {
    const name = row.words ?? wordsOf(row.name);
    const area = row.areaWords ?? wordsOf(row.area);
    let score = 0;
    let inName = 0;
    for (const word of asked) {
      const joined = (w: string, i: number) => w + (name[i + 1] ?? '');
      // "superindo" juga berarti Super Indo
      if (name.includes(word) || (word.length > 5 && name.some((w, i) => joined(w, i) === word))) score += 1.2;
      else if (name.some((w, i) => w.startsWith(word) || (word.length > 5 && joined(w, i).startsWith(word)))) score += 0.7;
      else if (area.some((w) => w.startsWith(word))) {
        score += 0.6;
        continue;
      } else {
        if (!slack--) return null;
        continue;
      }
      inName++;
    }
    if (!inName) return null;
    const full = name.join(' ');
    if (name.join('') === asked.join('')) score += 4;
    else if (full.startsWith(`${phrase} `)) score += 2;
    else if (full.startsWith(phrase)) score += 1.5;
    score -= Math.max(0, name.length - asked.length) * 0.25;
    score += row.weight / 4 + (row.own ? 3 : 0);
    // Yang dekat didahulukan, tetapi tempat terkenal di kota lain tetap terlihat
    return score - Math.min(3, Math.log10(1 + distanceKm(row.point, near)));
  };
  const rateAll = (slack: number) =>
    rows.flatMap((row) => {
      const score = rate(row, slack);
      return score === null ? [] : [{ row, score }];
    });
  let scored = rateAll(0);
  // "sambal bu rudy" padahal namanya "Depot Bu Rudy": satu kata boleh meleset bila yang lain cocok
  if (!scored.length && asked.length > 2) scored = rateAll(1);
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
function load<T, R = T>(name: string, read: (data: T) => R = (data) => data as unknown as R): Promise<R> {
  let file = files.get(name);
  if (!file) {
    file = fetch(`${FOLDER}/${name}`, { signal: AbortSignal.timeout(15_000) }).then(async (res) => {
      if (!res.ok || !res.body) throw new Error(String(res.status));
      const body = name.endsWith('.gz') ? new Response(res.body.pipeThrough(new DecompressionStream('gzip'))) : res;
      return read(await body.json());
    });
    file.catch(() => files.delete(name));
    files.set(name, file);
    // Yang terlama dilepas supaya memori HP tidak penuh; browser masih menyimpan unduhannya
    if (files.size > KEPT) files.delete([...files.keys()].find((n) => /^\d/.test(n))!);
  }
  return file as Promise<R>;
}

const loadIndex = () => load<Index>('indeks.json');
/** Diunduh saat kolomnya disentuh supaya saran pertama tidak terlambat. */
export const warmPlaces = () => void loadIndex().catch(() => {});

function readRows({ a, t }: Shard): Row[] {
  const areaWords = a.map(wordsOf);
  const regions = a.map((area) => cleanRegion(area.split(', ').at(-1) ?? ''));
  return t.map(([name, at, lat, lng, weight]) => ({
    name,
    area: a[at],
    region: regions[at],
    point: { lat: lat / 1e4, lng: lng / 1e4 },
    weight,
    words: wordsOf(name),
    areaWords: areaWords[at],
  }));
}

/** Berkas yang areanya paling dekat dengan titik itu. */
export function cellsNear(cells: Cell[], { lat, lng }: GeoPoint, count: number): number[] {
  const gap = (from: number, to: number, at: number) => Math.max(from / 100 - at, 0, at - to / 100);
  return cells
    .map(([south, west, north, east, file]) => ({ file, far: Math.hypot(gap(south, north, lat), gap(west, east, lng)) }))
    .sort((x, y) => x.far - y.far)
    .slice(0, count)
    .map((c) => c.file);
}

interface Area {
  words: string[];
  point: GeoPoint;
}

/** Kecamatan atau kota yang disebut: "indomaret tebet" dicari di sekitar Tebet. */
async function findArea(asked: string[]): Promise<Area | null> {
  const areas = await load('wilayah.gz', (list: [string, number, number][]) =>
    list.map(([label, lat, lng]) => ({
      name: wordsOf(label.split(', ')[0]),
      words: wordsOf(label),
      point: { lat: lat / 1e4, lng: lng / 1e4 },
    }))
  );
  let best: Area | null = null;
  let top = 0;
  for (const { name, words, point } of areas) {
    if (!name.every((w) => asked.includes(w))) continue;
    const met = words.filter((w) => asked.includes(w)).length;
    // Yang kotanya ikut disebut lebih tepat; bila sama, yang tidak menyisakan kata
    const score = met - (words.length - met) / 10;
    if (score > top) [best, top] = [{ words: words.filter((w) => asked.includes(w)), point }, score];
  }
  return best;
}

/** Berkas yang perlu dibaca untuk ketikan ini. */
async function filesFor(asked: string[], near: GeoPoint): Promise<Set<number>> {
  const { s, b, u } = await loadIndex();
  const isBig = (word: string) => Object.hasOwn(b, word);
  const found = new Set<number>();
  const addBig = (word: string, center: GeoPoint, count: number) => {
    const [best, ...cells] = b[word];
    for (const file of [best, ...cellsNear(cells, center, count)]) found.add(file);
  };

  const keys = asked.filter((w) => w.length > 1 && !u.includes(w));
  // Kata terakhir mungkin belum selesai diketik: "indom" juga berarti indomaret
  const last = asked.at(-1)!;
  if (last.length > 2) {
    const longer = Object.keys(b).filter((w) => w !== last && w.startsWith(last));
    for (const word of longer.sort((x, y) => b[y].length - b[x].length).slice(0, 2)) addBig(word, near, 1);
  }
  // Kata paling panjang yang tidak ramai paling cepat menyaring
  const rare = (keys.length ? keys : asked).filter((w) => !isBig(w)).sort((x, y) => y.length - x.length).slice(0, 2);
  for (const word of rare) for (const file of shardsFor(s, word).slice(0, 3)) found.add(file);
  const big = keys.filter(isBig).sort((x, y) => b[x].length - b[y].length);
  if (big.length) {
    const area = asked.length > 1 ? await findArea(asked) : null;
    const busy = big.find((w) => !area?.words.includes(w)) ?? big[0];
    if (area) addBig(busy, area.point, 2);
    if (!rare.length || area) addBig(busy, near, 2);
  }
  return found;
}

/** Saran dari daftar di aplikasi dan dari tempat yang pernah dicatat. Melempar bila daftarnya gagal diunduh. */
export async function suggestPlaces(text: string, near: GeoPoint, own: PlaceHit[] = []): Promise<PlaceHit[]> {
  const asked = wordsOf(text);
  if (asked.join('').length < MIN_LETTERS) return [];
  const mine: Row[] = own.map((p) => ({ ...p, own: true, weight: 6 }));
  const parts = await Promise.all([...(await filesFor(asked, near))].map((n) => load(`${n}.gz`, readRows)));
  return rankPlaces([...mine, ...parts.flat()], text, near);
}

/**
 * Letak tempat dari nama dan alamat Google Maps yang ditempel pengguna: namanya harus sama persis, dan
 * kecamatan serta kotanya disebut di alamat itu.
 */
export async function placeFromAddress(address: string, near: GeoPoint): Promise<PlaceHit | null> {
  const [name, ...rest] = address.split(',');
  const where = wordsOf(rest.join(' '));
  const hits = await suggestPlaces(name, (await findArea(where))?.point ?? near);
  const same = wordsOf(name).join(' ');
  return hits.find((h) => wordsOf(h.name).join(' ') === same && wordsOf(h.area).every((w) => where.includes(w))) ?? null;
}

/** Halaman pencarian Google Maps; tautan tempatnya bisa ditempel kembali di kolom nama tempat. */
export const googleMapsSearch = (text: string) =>
  `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: text.trim().slice(0, 120) })}`;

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
