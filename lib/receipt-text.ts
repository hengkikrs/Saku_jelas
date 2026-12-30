/**
 * Mengubah baris teks hasil Tesseract menjadi isi transaksi. Teks dari foto
 * selalu mengandung salah baca, jadi total tidak diambil dari satu baris saja,
 * melainkan dari bukti yang saling menguatkan.
 */
import {
  BLUEPRINT_LIMITS,
  type ExpenseCategory,
  type OcrLineItem,
  type OcrReceiptResult,
  type PaymentMethod,
} from './types';
import { getTodayDateStr, normalizeDistrict } from './finance-utils';
import { hasOffWord, isDiscountName, settleReceipt, type Discount } from './receipt-sums';

export interface ReceiptLine {
  text: string;
  /** Keyakinan Tesseract, 0–100 */
  conf: number;
  /** Tinggi huruf; nama toko biasanya paling besar */
  size: number;
}

type Label = 'total' | 'subtotal' | 'tax' | 'service' | 'discount' | 'cash' | 'card' | 'change' | 'count';

/* ------------------------------ angka ------------------------------ */

const DIGIT_LIKE: Record<string, string> = { O: '0', o: '0', Q: '0', D: '0', l: '1', I: '1', '|': '1', S: '5', s: '5', B: '8' };

export interface Amount {
  value: number;
  /** Ditulis dengan pemisah ribuan atau Rp, jadi pasti uang */
  money: boolean;
  at: number;
}

/** Semua nominal pada satu baris, dari kiri ke kanan. */
export function amountsIn(text: string): Amount[] {
  const found: Amount[] = [];
  // Huruf yang mirip angka dibetulkan hanya di dalam gugus angka, misalnya "4S,5OO"
  // "£" hampir selalu angka 6 yang salah baca
  const fixed = text.replace(/£(?=[\d.,])/g, '6').replace(/(?<![A-Za-z])[\dOoQDlI|SsB]*\d[\dOoQDlI|SsB.,]*[\dOoQDlI|SsB](?![A-Za-z])/g, (m) =>
    (m.match(/\d/g) ?? []).length * 2.5 >= m.replace(/[.,]/g, '').length ? m.replace(/[^\d.,]/g, (c) => DIGIT_LIKE[c] ?? c) : m
  );
  const pattern =
    /(Rp\.?\s*)?(-\s?)?(?<!\d|\d[.,/:-]|[¢°§$&?*])(\d{1,3}(?:\s?[.,]\s?\d{3})+|\d{1,3}(?: \d{3})+(?!\d)|\d{3,8})(?:[.,]\d{1,2})?(?![\d/:%¢]|[.,]\d)/gi;
  for (const m of fixed.matchAll(pattern)) {
    const value = Number(m[3].replace(/\D/g, ''));
    if (!Number.isFinite(value) || value > 1_000_000_000) continue;
    const grouped = /[.,\s]/.test(m[3]);
    if (grouped && /^0/.test(m[3])) continue;
    found.push({ value, money: grouped || Boolean(m[1]), at: m.index });
  }
  return found;
}

/* ------------------------------ label ------------------------------ */

const LETTER_LIKE: Record<string, string> = { '0': 'o', '1': 'l', '!': 'l', '|': 'l', '5': 's', '$': 's', '4': 'a', '8': 'b', '@': 'a' };

/** Jarak ubah antara dua kata, berhenti lebih awal bila sudah lewat batas. */
function near(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    if (Math.min(...row) > max) return false;
    prev = row;
  }
  return prev[b.length] <= max;
}

// "bakar" hanya beda satu huruf dari "bayar", jadi kata itu harus persis
const slack = (word: string) => (word === 'bayar' ? 0 : word.length >= 7 ? 2 : word.length >= 5 ? 1 : 0);

function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9!|$@]+/)
    .map((w) => (/[a-z]/.test(w) ? w.replace(/[0-9!|$@]/g, (c) => LETTER_LIKE[c] ?? '') : ''))
    .filter(Boolean);
}

const LABEL_WORDS: [Label, string[]][] = [
  ['change', ['kembali', 'kembalian', 'change']],
  ['discount', ['diskon', 'discount', 'disc', 'potongan', 'voucher', 'promo', 'hemat']],
  ['tax', ['ppn', 'pajak', 'tax', 'pbl', 'pbi', 'pb', 'vat', 'pjk']],
  ['service', ['service', 'svc', 'layanan', 'admin', 'rounding', 'pembulatan']],
  ['subtotal', ['subtotal', 'subttl', 'dpp']],
  ['total', ['total', 'jumlah', 'nominal', 'tagihan', 'gtotal', 'grandtotal']],
  ['card', ['card', 'debit', 'debet', 'kredit', 'credit', 'qris', 'gopay', 'ovo', 'dana', 'shopeepay', 'linkaja', 'visa', 'mastercard', 'edc', 'flazz', 'emoney']],
  ['cash', ['tunai', 'cash', 'bayar', 'dibayar', 'pembayaran', 'payment', 'paid', 'pay']],
];

export function labelOf(text: string): Label | null {
  const words = wordsOf(text);
  // "tuna" bukan "tunai", jadi untuk kata itu jumlah hurufnya harus sama
  const has = (list: string[]) => list.some((k) => words.some((w) => near(w, k, slack(k)) && (k !== 'tunai' || w.length === k.length)));
  const joined = words.join(' ');
  // "T O T A L" dan "Sub Total" ditulis terpisah
  if (/\bs[a-z]{1,3} ?t?ota/.test(joined) || /\bharga jual\b|\bnet ?t? am(oun)?t\b/.test(joined)) return 'subtotal';
  if (/\bt o t a l\b/.test(joined)) return 'total';
  if (/\bp ?rest/.test(joined)) return 'tax';
  if (/\bnet sales?\b|\bdue\b/.test(joined)) return 'total';
  const isTotal = has(['total', 'jumlah', 'grandtotal']);
  if (isTotal && has(['item', 'items', 'qty', 'quantity', 'barang', 'pcs', 'poin', 'point'])) return 'count';
  if (isTotal && has(['bayar', 'belanja', 'tagihan', 'pembayaran', 'grand', 'transfer'])) return 'total';
  for (const [label, list] of LABEL_WORDS) if (has(list)) return label;
  // Baris bertarif 10% atau 11% adalah pajak walau tulisannya rusak
  return /\b1[01]([.,]0+)?\s?%/.test(text) ? 'tax' : null;
}

/* ------------------------------ total ------------------------------ */

interface Reading {
  label: Label | null;
  amounts: Amount[];
  line: ReceiptLine;
}

/** Salah baca yang selalu sama: "J1." untuk "Jl." dan "600m]" untuk "600ml". */
const repair = (text: string) => text.replace(/\bJ[1I|!l]\s?[.,]/gi, 'Jl.').replace(/(\d)m[\]|1I!](?!\w)/g, '$1ml');

function readLines(lines: ReceiptLine[]): Reading[] {
  const out = lines
    .map((line) => ({ ...line, text: repair(line.text) }))
    .map((line) => ({ label: labelOf(line.text), amounts: amountsIn(line.text), line }));
  // Label dan angkanya kadang terpisah baris; angka sendirian di bawahnya adalah miliknya
  for (let i = 0; i < out.length - 1; i++) {
    const next = out[i + 1];
    if (out[i].label && out[i].label !== 'count' && !out[i].amounts.length && !next.label && next.amounts.length === 1) {
      if (wordsOf(next.line.text).every((w) => w.length < 3)) out[i].amounts = next.amounts;
    }
  }
  // "TOTAL, PAJAK, GRAND TOTAL" atau "Jumlah, Diskon, Total": yang pertama sebenarnya subtotal
  const says = (r: Reading, word: string) => wordsOf(r.line.text).some((w) => near(w, word, 1));
  const grand = out.findIndex((r) => r.label === 'total' && says(r, 'grand'));
  const final = grand > 0 ? grand : out.findIndex((r) => r.label === 'total' && says(r, 'total') && r.amounts.length > 0);
  for (const r of out.slice(0, Math.max(0, final))) if (r.label === 'total' && (grand > 0 || !says(r, 'total'))) r.label = 'subtotal';
  return out;
}

const last = (r: Reading) => (r.amounts.filter((a) => a.money).at(-1) ?? r.amounts.filter((a) => a.value >= 1000).at(-1))?.value ?? 0;

interface TotalVote {
  value: number;
  /** Jenis bukti yang mendukung nilai ini beserta bobotnya di tiap lintasan */
  why: Map<string, number[]>;
}

/** Bukti yang hanya menebak; tidak ikut menentukan yakin atau tidaknya hasil */
const WEAK = new Set(['subtotal', 'barang', 'terbesar', 'tunai', 'mirip']);

/**
 * Angka di baris total yang sebagian hurufnya rusak, misalnya "5¢,000" menjadi
 * "5?000". Dipakai untuk mencocokkan calon dari hitungan lain.
 */
function damagedTotal(text: string): string | null {
  const tail = text.replace(/^.*?t.?[o0]t.?[a4]\S*/i, '').replace(/^\W*R[pPeo:.>¢-]+(?=.*\d)/, '');
  const mask = tail
    .trim()
    .replace(/£/g, '6')
    .replace(/(\d)\s+(\S{1,3})$/, '$1.$2')
    .replace(/[\s:;-]/g, '')
    // "16.50" kehilangan angka terakhirnya: ribuan selalu tiga angka
    .replace(/([.,])(\S{1,2})$/, (_, dot: string, end: string) => dot + end.padEnd(3, '?'))
    .replace(/[.,]/g, '')
    .replace(/[^\d]/g, (c) => DIGIT_LIKE[c] ?? '?');
  const known = (mask.match(/\d/g) ?? []).length;
  return mask.length >= 4 && mask.length <= 9 && known >= 3 && known >= mask.length * 0.6 && !mask.startsWith('0') ? mask : null;
}

const oneDigitOff = (a: number, b: number) => {
  const x = String(a);
  const y = String(b);
  return x.length === y.length && [...x].filter((c, i) => c !== y[i]).length === 1;
};

/** Kumpulkan bukti untuk tiap calon total dari semua lintasan baca. */
export function voteTotal(reads: { rows: Reading[]; items: OcrLineItem[] }[]): Map<number, TotalVote> {
  const votes = new Map<number, TotalVote>();
  const add = (value: number, points: number, why: string) => {
    if (value < 100) return;
    const vote = votes.get(value) ?? { value, why: new Map<string, number[]>() };
    vote.why.set(why, [...(vote.why.get(why) ?? []), points]);
    votes.set(value, vote);
  };
  const masks: [string, number][] = [];

  reads.forEach(({ rows, items }, pass) => {
    // Lintasan pertama membaca baris utuh, jadi label dan angkanya lebih sering berpasangan benar
    const weight = pass ? 0.7 : 1;
    for (const r of rows) {
      if (r.label !== 'total') continue;
      const value = last(r);
      const points = (5 + (/grand|bayar|belanja|tagihan/i.test(r.line.text) ? 2 : 0) + r.line.conf / 50) * weight;
      if (value) add(value, r.amounts.some((a) => a.money && a.value === value) ? points : points * 0.6, 'label');
      else {
        const mask = damagedTotal(r.line.text);
        if (mask && !mask.includes('?')) add(Number(mask), points * 0.7, 'label');
        else if (mask) masks.push([mask, points * 0.7]);
      }
    }
    // Tunai dan kembalian kadang sebaris: "Pay Cash 50.000   Change 9.000"
    for (const r of rows) {
      if (r.label !== 'change' || r.amounts.length < 2) continue;
      const values = r.amounts.map((a) => a.value);
      add(Math.max(...values) - Math.min(...values), 4 * weight, 'kembalian');
    }

    // Di bagian bawah struk urutannya selalu total, tunai, kembali, walau labelnya salah baca
    const start = rows.findIndex((r) => r.label === 'subtotal' || r.label === 'total' || r.label === 'count');
    const tail = start < 0 ? [] : rows.slice(start).map(last);
    const settled = new Set<number>();
    tail.forEach((value, i) => {
      if (!value || settled.has(value)) return;
      const paid = tail.findIndex((v, c) => c > i && v > value && tail.indexOf(v - value, c + 1) > c);
      if (paid < 0) return;
      settled.add(value);
      add(value, 2.5 * weight, 'urutan');
    });
    // Angka yang sama di beberapa baris bawah, misalnya jumlah, total, lalu tunai pas
    for (const value of new Set(tail)) if (value && tail.filter((v) => v === value).length > 1) add(value, 2 * weight, 'berulang');

    const goods = items.reduce((n, i) => n + i.price, 0);
    if (goods) add(goods, (items.length > 1 ? 2.5 : 1.5) * weight, 'barang');
    // Tanpa label apa pun: angka terbesar yang ditulis sebagai uang
    const loose = rows.filter((r) => !r.label).flatMap((r) => r.amounts.filter((a) => a.money).map((a) => a.value));
    if (loose.length && !rows.some((r) => r.label === 'total' && last(r))) add(Math.max(...loose), 0.8 * weight, 'terbesar');
  });

  // Hitungan memakai angka dari semua lintasan: yang satu sering membaca apa yang terlewat di yang lain
  const seen = (label: Label) => [...new Set(reads.flatMap(({ rows }) => rows.filter((r) => r.label === label).map(last)))].filter(Boolean);
  const [cash, change, card, subtotals, taxes, services, discounts] = (
    ['cash', 'change', 'card', 'subtotal', 'tax', 'service', 'discount'] as Label[]
  ).map(seen);
  for (const c of cash) {
    for (const k of change) if (c > k) add(c - k, 4, 'kembalian');
    add(c, 1.5, 'tunai');
  }
  for (const c of card) add(c, 3, 'kartu');
  const extras = new Set([0, ...taxes, ...services, ...taxes.flatMap((x) => services.map((s) => x + s))]);
  for (const s of subtotals) {
    for (const e of extras) {
      for (const d of [0, ...discounts]) {
        if (e || d) add(s + e - d, 3, 'hitungan');
        else add(s, 1, 'subtotal');
      }
    }
  }

  const candidates = [...votes.values()];
  for (const [mask, points] of masks) {
    const shape = new RegExp(`^${mask.replace(/\?/g, '\\d')}$`);
    const fits = candidates.filter((v) => shape.test(String(v.value)));
    for (const v of fits) add(v.value, points, 'label');
    // Tidak ada hitungan yang cocok: harga di Indonesia hampir selalu berakhiran nol
    if (!fits.length && /^\d+\?+$/.test(mask)) add(Number(mask.replace(/\?/g, '0')), points * 0.6, 'label');
  }
  // Satu angka meleset dari baris total: kemungkinan besar baris itulah yang salah baca
  for (const v of candidates) {
    if (!['kembalian', 'hitungan', 'barang'].some((k) => v.why.has(k))) continue;
    for (const l of candidates) if (l.why.has('label') && oneDigitOff(v.value, l.value)) add(v.value, Math.max(...l.why.get('label')!) * 0.6, 'mirip');
  }
  return votes;
}

export function bestTotal(votes: Map<number, TotalVote>): (TotalVote & { sure: boolean }) | null {
  const list = [...votes.values()].map((v) => {
    let score = 0;
    let solid = 0;
    for (const [kind, points] of v.why) {
      // Salah baca yang sama bisa terulang di tiap lintasan, jadi ulangannya hanya menambah sedikit
      const top = Math.max(...points);
      score += top + (points.reduce((n, p) => n + p, 0) - top) * 0.15;
      if (!WEAK.has(kind)) solid++;
    }
    const counted = v.why.has('hitungan') || v.why.has('kembalian');
    // Total seperti 118.003 jarang ada; tanpa hitungan yang cocok kemungkinan nolnya salah baca
    const agreed = v.value % 10 === 0 || counted ? v.why.has('label') || (v.why.has('hitungan') && v.why.has('kembalian')) : false;
    if (v.value % 100 === 0) score += 0.8;
    return { ...v, sure: solid >= 2 && agreed, score: score + Math.max(0, solid - 1) * 1.5 };
  });
  return list.sort((x, y) => y.score - x.score || y.value - x.value)[0] ?? null;
}

/* ------------------------------ barang ------------------------------ */

const letters = (s: string) => (s.match(/[a-z]/gi) ?? []).length;

function cleanName(raw: string): string {
  return raw
    .replace(/[|~_"“”‘’«»<>{}\[\]\\=]+/g, ' ')
    .replace(/^[^a-z0-9]+|[^a-z0-9)%]+$/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const looksLikeName = (s: string) =>
  letters(s) >= 3 && letters(s) >= s.replace(/\s/g, '').length * 0.6 && wordsOf(s).some((w) => w.length >= 3 && /[aiueoy]/.test(w));

/** "Paket Promo Hemat 25.000": menyebut promo, tetapi tanpa minus dan dengan nama barang. */
const soldAsPromo = ({ label, line: { text } }: Reading) =>
  label === 'discount' && !/[-−(]\s*(?:Rp\.?\s*)?\d/i.test(text) && hasOffWord(text) && !isDiscountName(text.replace(/[\d.,]{4,}/g, ' '));

/** Setiap baris potongan, dari atas ke bawah. */
const readDiscounts = (rows: Reading[]): Discount[] =>
  rows.filter((r) => r.label === 'discount' && !soldAsPromo(r) && last(r) > 0).map((r) => ({ name: cleanName(r.line.text), amount: last(r) }));

function readItems(rows: Reading[]): OcrLineItem[] {
  const end = rows.findIndex((r) => r.label && r.label !== 'discount' && r.label !== 'count' && r.amounts.length > 0);
  const body = rows.slice(0, end < 0 ? rows.length : end);
  const items: OcrLineItem[] = [];
  let pending = '';
  for (const row of body) {
    const { line, amounts } = row;
    const label = soldAsPromo(row) ? null : row.label;
    const money = amounts.filter((a) => a.money);
    if (label || findDate(line.text) || /\b(telp|phone|npwp|fax|jl|jalan|kasir|cashier|struk|nota|no|spbu|harga|volume|shift|pompa)\b/i.test(line.text)) { pending = ''; continue; }
    if (!money.length) {
      const name = cleanName(line.text);
      pending = looksLikeName(name) && line.conf > 45 ? name : '';
      continue;
    }
    const price = money.at(-1)!.value;
    let head = line.text.slice(0, money[0].at);
    let qty = 0;
    const front = head.match(/^\W*(\d{1,2})\s?[xX]?\s+(?=[A-Za-z])/);
    if (front) { qty = Number(front[1]); head = head.slice(front[0].length); }
    const back = head.match(/\s(\d{1,3})\s*[xX@]?\s*(?:Rp\.?)?\s*$/);
    if (back && !qty) { qty = Number(back[1]); head = head.slice(0, back.index); }
    // "2 x 10.000 20.000": jumlah = harga total dibagi harga satuan
    if (money.length > 1 && money[0].value > 0 && price % money[0].value === 0 && price / money[0].value < 100) qty = price / money[0].value;
    let name = cleanName(head.replace(/@\s*$/, ''));
    if (!looksLikeName(name)) { name = pending; }
    pending = '';
    if (!name || price <= 0 || line.conf < 35) continue;
    items.push({ name: name.slice(0, 120), qty: qty || 1, price });
  }
  return items.slice(0, 30);
}

/* ------------------------------ tanggal ------------------------------ */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'mei|may', 'jun', 'jul', 'agu|aug|ags', 'sep', 'okt|oct', 'nov', 'des|dec'];

export function findDate(text: string, today = getTodayDateStr()): string | null {
  const build = (y: number, m: number, d: number) => {
    if (y < 100) y += 2000;
    if (y < 2000 || m < 1 || m > 12 || d < 1 || d > new Date(y, m, 0).getDate()) return null;
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return iso <= today ? iso : null;
  };
  const iso = text.match(/(20\d\d)\s?[-/.]\s?(\d{1,2})\s?[-/.]\s?(\d{1,2})(?!\d)/);
  if (iso) return build(+iso[1], +iso[2], +iso[3]);
  const dmy = text.match(/(?<![\d.,])(\d{1,2})\s?([-/.])\s?(\d{1,2})\s?\2\s?(20\d\d|\d\d)(?!\d)/);
  if (dmy) return build(+dmy[4], +dmy[3], +dmy[1]) ?? build(+dmy[4], +dmy[1], +dmy[3]);
  const named = text.toLowerCase().match(/(?<!\d)(\d{1,2})[\s\-/.]*([a-z]{3,9})[\s\-/.,']*(20\d\d|\d\d)(?!\d)/);
  if (named) {
    const month = MONTHS.findIndex((m) => new RegExp(`^(${m})`).test(named[2]));
    if (month >= 0) return build(+named[3], month + 1, +named[1]);
  }
  return null;
}

export function findTime(text: string): string | null {
  const m = text.match(/(?<![\d.,])([01]?\d|2[0-3])\s?:\s?([0-5]\d)(?!\d)/) ?? text.match(/\d{2,4}\s?-\s?([01]\d|2[0-3])[.]([0-5]\d)(?!\d)/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

/* ------------------------------ toko ------------------------------ */

/** Toko yang sering muncul; namanya dikenali walau ada huruf yang salah baca. */
const BRANDS: [string, ExpenseCategory][] = [
  ['Indomaret', 'Belanja Harian'], ['Alfamart', 'Belanja Harian'], ['Alfamidi', 'Belanja Harian'],
  ['Superindo', 'Belanja Harian'], ['Hypermart', 'Belanja Harian'], ['Transmart', 'Belanja Harian'],
  ['Lawson', 'Belanja Harian'], ['FamilyMart', 'Belanja Harian'], ['Circle K', 'Belanja Harian'],
  ['Lotte Mart', 'Belanja Harian'], ['Ranch Market', 'Belanja Harian'], ['Hero Supermarket', 'Belanja Harian'],
  ['Farmers Market', 'Belanja Harian'], ['Food Hall', 'Belanja Harian'], ['Grand Lucky', 'Belanja Harian'],
  ['Lotte Grosir', 'Belanja Harian'], ['Indogrosir', 'Belanja Harian'], ['All Fresh', 'Belanja Harian'],
  ['Pertamina', 'Transportasi'], ['Pertamax', 'Transportasi'], ['Pertalite', 'Transportasi'], ['Shell', 'Transportasi'],
  ['Gojek', 'Transportasi'], ['Bluebird', 'Transportasi'], ['Transjakarta', 'Transportasi'],
  ['Starbucks', 'Makanan & Minuman'], ['Kopi Kenangan', 'Makanan & Minuman'], ['Janji Jiwa', 'Makanan & Minuman'],
  ['Chatime', 'Makanan & Minuman'], ['McDonald', 'Makanan & Minuman'], ['Solaria', 'Makanan & Minuman'],
  ['HokBen', 'Makanan & Minuman'], ['Pizza Hut', 'Makanan & Minuman'], ['Richeese', 'Makanan & Minuman'],
  ['Breadtalk', 'Makanan & Minuman'], ['Mixue', 'Makanan & Minuman'], ['Burger King', 'Makanan & Minuman'],
  ['Guardian', 'Kesehatan'], ['Watsons', 'Kesehatan'], ['Kimia Farma', 'Kesehatan'], ['Century', 'Kesehatan'],
  ['Gramedia', 'Pendidikan'], ['Cinema XXI', 'Hiburan'], ['Cinepolis', 'Hiburan'], ['Timezone', 'Hiburan'],
  ['Telkomsel', 'Tagihan & Utilitas'], ['Indihome', 'Tagihan & Utilitas'],
];

const CATEGORY_WORDS: [ExpenseCategory, RegExp][] = [
  ['Tagihan & Utilitas', /\b(pln|token listrik|listrik|kwh|pdam|internet|wifi bulanan|pulsa|paket data|bpjs|telepon|indihome)\b/gi],
  ['Transportasi', /\b(spbu|pertalite|pertamax|solar|bensin|bbm|liter|tol|parkir|parking|tiket kereta|kai|ojek|taksi|taxi|bengkel|oli)\b/gi],
  ['Kesehatan', /\b(apotek|apotik|farma|klinik|rumah sakit|dokter|obat|tablet|kapsul|sirup|vitamin|masker|paracetamol|resep)\b/gi],
  ['Pendidikan', /\b(buku|toko buku|sekolah|kursus|kampus|universitas|spp|alat tulis|pensil|fotokopi|fotocopy)\b/gi],
  ['Hiburan', /\b(bioskop|cinema|cgv|xxi|karaoke|studio|tiket masuk|wahana|game)\b/gi],
  ['Tempat Tinggal', /\b(kost|kos|sewa|kontrakan|furnitur|mebel|cat tembok|semen|laundry|galon)\b/gi],
  ['Makanan & Minuman', /\b(resto|restoran|restaurant|rumah makan|warung|kopi|coffee|cafe|kafe|bakery|bakso|ayam|nasi|mie|soto|sate|es teh|teh|tea|latte|burger|pizza|roti|bread|cake|dine in|take away|takeaway|meja|table|pax|chicken|rice|juice|jus|croissant|donat|seafood|dimsum|ramen|sushi)\b/gi],
  ['Belanja Harian', /\b(minimarket|supermarket|swalayan|mart|toserba|pasar|grosir|beras|minyak|telur|susu|sabun|shampo|deterjen|tisu|tissue|gula|tepung|indomie|kantong plastik|sayur|buah)\b/gi],
];

const ADDRESS = /\b(jl|jln|jalan|ruko|rukan|komplek|kompleks|blok|mall|plaza|lantai|lt|kel|kec|kab|kota|raya|rt|rw|jakarta|bandung|surabaya|tangerang|bekasi|depok|bogor|semarang|yogyakarta|medan|makassar|denpasar|bali|malang|solo|palembang)\b/i;
const NOT_A_SHOP = /\b(telp|tlp|phone|hp|npwp|fax|kasir|cashier|tgl|tanggal|date|jam|time|struk|nota|receipt|invoice|order|table|meja|no|pos|check|items?|selamat datang|welcome|www|http|copy|customer|pelanggan|berhasil|sukses|success|pembayaran|transfer|transaksi|bukti|qris)\b|\.com|\d{2}:\d{2}/i;

/** Tulisan struk biasanya kapital semua; dirapikan supaya enak dibaca di daftar. */
export function tidyCase(raw: string): string {
  if (/[a-z]{2}/.test(raw)) return raw;
  return raw
    .split(' ')
    // Singkatan seperti RM, PT, dan ukuran seperti 1L dibiarkan
    .map((w) => (/^\d|^[^AIUEOY]{1,3}$/.test(w) && !/^JL/i.test(w) ? w : w.toLowerCase().replace(/(^|[(/&.-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())))
    .join(' ');
}

function brandIn(text: string): [string, ExpenseCategory] | null {
  const words = wordsOf(text);
  for (const brand of BRANDS) {
    const key = brand[0].toLowerCase().replace(/[^a-z]/g, '');
    // Satu kata lebih: "SUPER INDO" dan "FAMILY MART" kadang ditulis terpisah
    const span = brand[0].split(' ').length + 1;
    for (let i = 0; i < words.length; i++) {
      for (let n = 1; n <= span; n++) if (near(words.slice(i, i + n).join(''), key, key.length >= 7 ? 1 : 0)) return brand;
    }
  }
  return null;
}

/** Minimarket atau supermarket yang dikenal dari namanya. */
export const isGrocer = (merchant: string) => brandIn(merchant)?.[1] === 'Belanja Harian';

function findBrand(lines: ReceiptLine[]): [string, ExpenseCategory] | null {
  for (const { text } of lines) {
    const brand = brandIn(text);
    if (brand) return brand;
  }
  return null;
}

function findShop(rows: Reading[]): string {
  // Bukti transfer dan QRIS menyebut penerimanya
  const to = rows.findIndex(({ line }) => /^\W*(nama )?(penerima|merchant|kepada|tujuan)\b/i.test(line.text));
  if (to >= 0) {
    const same = cleanName(rows[to].line.text.replace(/^\W*(nama )?(penerima|merchant|kepada|tujuan)/i, ''));
    const name = looksLikeName(same) ? same : cleanName(rows[to + 1]?.line.text ?? '');
    if (looksLikeName(name)) return tidyCase(name);
  }
  const stop = rows.findIndex((r) => r.amounts.some((a) => a.money) || r.label);
  const head = rows.slice(0, stop < 0 ? 8 : Math.min(8, stop));
  let best = '';
  let top = 0;
  head.forEach(({ line }, i) => {
    const name = cleanName(line.text);
    if (!looksLikeName(name) || letters(name) < 4 || line.conf < 45 || NOT_A_SHOP.test(name) || findDate(line.text)) return;
    if (ADDRESS.test(name) && /\d|jl|jalan|jakarta/i.test(name)) return;
    const score = line.size * (1 - i * 0.07) * (line.conf / 100);
    if (score > top) { top = score; best = name; }
  });
  return tidyCase(best);
}

function findAddress(rows: Reading[]): string {
  const head = rows.slice(0, 12);
  const at = head.findIndex(({ line }) => /\b(jl|jln|jalan|ruko|rukan|komplek|mall|plaza)\b/i.test(line.text) && line.conf > 45);
  if (at < 0) return '';
  const parts = [cleanName(head[at].line.text)];
  const next = head[at + 1];
  if (next && ADDRESS.test(next.line.text) && next.line.conf > 45 && !findDate(next.line.text) && !next.label) parts.push(cleanName(next.line.text));
  return tidyCase(parts.join(', ').replace(/,\s*,/g, ',')).slice(0, 160);
}

function findPayment(text: string): PaymentMethod | null {
  if (/\bqr ?is\b/i.test(text)) return 'QRIS';
  if (/\b(go-?pay|ovo|shopee ?pay|link ?aja|e-?wallet)\b/i.test(text) || /\bDANA\b/.test(text)) return 'E-Wallet';
  if (/\b(bi-?fast|m-?transfer|transfer|virtual account)\b/i.test(text)) return 'Transfer Bank';
  if (/\b(kartu kredit|kredit|credit|visa|master ?card)\b/i.test(text)) return 'Kartu Kredit';
  if (/\b(debit|debet|flazz|e-?money|brizzi|edc|[a-z]+ card|card)\b/i.test(text)) return 'Kartu Debit';
  if (/\b(tunai|cash|kembali(an)?|change)\b/i.test(text)) return 'Tunai';
  return null;
}

/* ------------------------------ gabungan ------------------------------ */

/** Keterangan singkat dari isi belanjaan, atau dari nama tokonya bila daftarnya kosong. */
export function receiptTitle(items: OcrLineItem[], merchant: string, method: PaymentMethod): string {
  const names = items.map((i) => i.name);
  if (names.length > 2) return `${names[0]} dan ${names.length - 1} lainnya`;
  if (names.length) return names.join(' & ');
  if (merchant) return `${method === 'Transfer Bank' ? 'Transfer ke' : 'Belanja di'} ${merchant}`;
  return 'Pembelian dari struk';
}

export type ReceiptReading = OcrReceiptResult & {
  /** Bukti total sudah saling cocok, jadi foto tidak perlu dibaca ulang */
  sure: boolean;
};

/**
 * Gabungkan satu atau beberapa lintasan baca atas struk yang sama. Total
 * ditentukan bersama; isian lain diambil dari lintasan pertama yang memuatnya.
 */
export function parseReceipt(passes: ReceiptLine[][], now = new Date()): ReceiptReading {
  const today = getTodayDateStr();
  const reads = passes.map((lines) => {
    const rows = readLines(lines.filter((l) => l.text.trim()));
    return { rows, items: readItems(rows) };
  });
  const winner = bestTotal(voteTotal(reads));
  const total = winner?.value ?? 0;
  const sure = Boolean(winner?.sure);

  const pick = <T,>(get: (r: (typeof reads)[number]) => T | null | undefined | '' | 0): T | undefined => {
    for (const r of reads) { const v = get(r); if (v) return v as T; }
    return undefined;
  };
  const money = (label: Label, max: number) =>
    pick((r) => r.rows.filter((x) => x.label === label).map(last).find((v) => v > 0 && v <= max)) ?? 0;

  // Daftar barang yang jumlahnya cocok dengan subtotal atau total lebih dipercaya
  const subtotal = money('subtotal', total * 2 || Infinity);
  const goods = (list: OcrLineItem[]) => list.reduce((n, i) => n + i.price, 0);
  const items = (reads.find((r) => r.items.length && [total, subtotal].includes(goods(r.items))) ?? reads.find((r) => r.items.length))?.items ?? [];
  const discounts = pick((r) => { const list = readDiscounts(r.rows); return list.length ? list : null; }) ?? [];
  // Barang yang lebih mahal dari seluruh belanjaan pasti salah baca
  const ceiling = Math.max(total, subtotal) + discounts.reduce((n, d) => n + d.amount, 0);
  const settled = settleReceipt({
    lines: items.filter((i) => !total || i.price <= ceiling).map((i) => ({ ...i, name: tidyCase(i.name) })),
    discounts,
    discount: 0,
    tax: money('tax', total * 0.3),
    service: money('service', total * 0.3),
    subtotal,
    // Uang tunai dan kembaliannya sudah ikut menentukan totalnya di atas
    total,
    cash: 0,
    change: 0,
  });
  const kept = settled.items;

  const text = passes.map((lines) => lines.map((l) => l.text).join('\n')).join('\n');
  const brand = pick((r) => findBrand(r.rows.filter((x) => x.line.conf > 40).map((x) => x.line)));
  const shop = pick((r) => findShop(r.rows));
  // Nama di kepala struk lebih lengkap ("Alfamart Kemang") bila memuat mereknya
  const merchant = (brand && !(shop && shop.toLowerCase().includes(brand[0].toLowerCase())) ? brand[0] : shop) ?? '';
  const address = pick((r) => findAddress(r.rows)) ?? '';
  const date = pick((r) => pickFrom(r.rows, (t) => findDate(t, today)));
  const time = pick((r) => pickFrom(r.rows, findTime));

  let category: ExpenseCategory = brand?.[1] ?? 'Lainnya';
  if (!brand) {
    let top = 0;
    const where = `${merchant}\n${merchant}\n${kept.map((i) => i.name).join('\n')}\n${text}`;
    for (const [name, words] of CATEGORY_WORDS) {
      const hits = (where.match(words) ?? []).length;
      if (hits > top) { top = hits; category = name; }
    }
  }

  const paymentMethod = pick((r) => findPayment(r.rows.map((x) => x.line.text).join('\n'))) ?? 'Tunai';
  const title = receiptTitle(kept, merchant, paymentMethod);
  const missing: OcrReceiptResult['missing'] = [];
  if (!total) missing.push('total');
  if (!merchant) missing.push('merchant');
  if (!date) missing.push('date');
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  return {
    merchant: merchant.slice(0, BLUEPRINT_LIMITS.merchantMax),
    title: title.slice(0, BLUEPRINT_LIMITS.titleMax),
    location: address,
    address,
    district: normalizeDistrict(address || merchant),
    date: date ?? today,
    time: time ?? (date && date !== today ? '12:00' : clock),
    tax: settled.tax,
    discount: settled.discount,
    total,
    paymentMethod,
    category,
    items: kept,
    rawText: (passes[0] ?? []).map((l) => l.text).join('\n').trim().slice(0, 4000),
    confidence: !total ? 'rendah' : sure ? 'tinggi' : winner!.why.has('label') ? 'sedang' : 'rendah',
    missing,
    sure,
  };
}

function pickFrom<T>(rows: Reading[], get: (text: string) => T | null): T | null {
  for (const r of rows) { const v = get(r.line.text); if (v) return v; }
  return null;
}
