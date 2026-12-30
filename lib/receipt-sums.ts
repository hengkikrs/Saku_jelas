/**
 * Memisahkan barang dari potongan harga di struk. Tulisan saja tidak cukup:
 * "Paket Promo Hemat" adalah barang, sedangkan "Potongan Harga 6.000" bukan,
 * walau keduanya ditulis tanpa tanda minus. Yang memutuskan adalah hitungannya.
 */
import { BLUEPRINT_LIMITS, type OcrLineItem } from './types';

const OFF_WORD =
  /^(disc|dis|discount|disk|diskon|potongan|pot|potong|hemat|voucher|vcr|promo|promosi|cashback|rabat|rebate|kupon|coupon|korting)$/;
/** Kata yang menemani potongan tanpa menjadikannya nama barang */
const FILLER =
  /^(\d+(rb|k|x)?|x|rp|item|items|harga|member|anggota|anda|total|jumlah|poin|point|ongkir|beli|gratis|free|get|buy|dapat|belanja|produk|product|barang|spesial|special|khusus|toko|merchant|kasir|bank|kartu|hari|ini|off|all|tambahan|extra|you|saved?|amount)$/;

const wordsIn = (name: string) => name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
export const hasOffWord = (name: string) => wordsIn(name).some((w) => OFF_WORD.test(w));

/** "Disc Item", "Diskon 10%", "Voucher Ongkir": seluruh barisnya hanya menyebut potongan. */
export const isDiscountName = (name: string) =>
  hasOffWord(name) && wordsIn(name).every((w) => OFF_WORD.test(w) || FILLER.test(w));

/** "Anda hemat 12.900" hanya mengulang jumlah potongan yang sudah tertulis di atasnya. */
const isRecap = (name: string) =>
  /\b(anda|kamu|you)\s+(ber)?(hemat|saved?)\b|\b(total|jumlah)\s+(diskon|disc|discount|potongan|hemat|promo|penghematan)\b/i.test(name);

export interface Discount {
  name: string;
  amount: number;
}

export interface ReceiptSums {
  /** Baris di daftar barang; harga minus berarti potongan */
  lines: OcrLineItem[];
  /** Potongan yang sudah dikenali sebagai potongan */
  discounts: Discount[];
  /** Jumlah potongan yang ditulis sebagai satu angka, 0 bila tidak ada */
  discount: number;
  tax: number;
  service: number;
  subtotal: number;
  total: number;
  cash: number;
  change: number;
}

export interface Settled {
  items: OcrLineItem[];
  discount: number;
  /** Pajak dan layanan yang ditambahkan di atas harga barang */
  tax: number;
  total: number;
  confidence: 'tinggi' | 'sedang' | 'rendah';
}

const sum = (list: number[]) => list.reduce((n, v) => n + v, 0);
const goodsOf = (items: OcrLineItem[]) => sum(items.map((i) => i.price));
const unique = (list: number[]) => [...new Set(list)];
const near = (a: number, b: number) => Math.abs(a - b) <= 2;
const positive = (list: number[]) => unique(list).filter((v) => v > 0);

/** Jumlah dari setiap gabungan potongan; struk yang mengulang angkanya cocok dengan salah satunya. */
function subsetSums(values: number[]): number[] {
  let sums = [0];
  for (const v of values.slice(0, 10)) sums = unique([...sums, ...sums.map((s) => s + v)]);
  return sums;
}

/** Barang + pajak - potongan = total. Dicari susunan yang membuat hitungan itu benar. */
export function settleReceipt(r: ReceiptSums): Settled {
  const minus = r.lines.filter((l) => l.price < 0).map((l) => -l.price);
  const plus = r.lines.filter((l) => l.price > 0);
  const named = plus.filter((l) => isDiscountName(l.name));
  const maybe = plus.filter((l) => hasOffWord(l.name));
  // Potongan tanpa tanda minus: tebakan terbaik dulu, lalu dua kemungkinan lainnya
  const splits = [named, maybe, []].filter((s, i, all) => i === 0 || all[i - 1].length !== s.length);

  const extra = r.tax + r.service;
  const extras = unique([extra, 0, r.tax, r.service]);
  const paid = r.cash > r.change ? r.cash - r.change : 0;
  // Yang tersalin sebagai total kadang uang tunainya, atau jumlah sebelum potongan
  const targets = positive([r.total, paid, r.change > 0 ? r.total - r.change : 0]);
  const listed = r.discounts.filter((d) => d.amount > 0);
  const real = listed.filter((d) => !isRecap(d.name)).map((d) => d.amount);

  /** Harga satuan yang tertulis sebagai harga baris ketahuan dari jumlahnya. */
  const priced = (goods: OcrLineItem[]) =>
    r.subtotal && near(goodsOf(goods), r.subtotal) ? [goods] : [goods, goods.map((i) => ({ ...i, price: i.price * i.qty }))];

  const offsOf = (split: OcrLineItem[]) => {
    const inside = [...minus, ...split.map((l) => l.price)];
    const whole = positive([sum(real), sum(inside), r.discount, sum(real) + sum(inside), r.discount + sum(inside)]);
    return { whole, any: positive([...whole, ...subsetSums([...listed.map((d) => d.amount), ...inside])]) };
  };

  const find = (tolerance: number, withDiscount: boolean): Settled | null => {
    for (const total of targets) {
      for (const split of splits) {
        const goods = plus.filter((l) => !split.includes(l));
        const { whole, any } = offsOf(split);
        const offs = withDiscount ? (tolerance > 2 ? whole : any) : [0];
        for (const items of priced(goods)) {
          const base = goodsOf(items) || r.subtotal;
          if (!base) continue;
          for (const discount of offs) {
            for (const tax of extras) {
              if (Math.abs(base + tax - discount - total) > tolerance) continue;
              // Potongannya tertulis tetapi hitungannya pas tanpa itu: harga barangnya mungkin sudah dipotong
              const unsure = !withDiscount && total !== paid && real.length + minus.length > 0;
              return { items, discount, tax, total, confidence: tolerance > 2 || unsure ? 'sedang' : 'tinggi' };
            }
          }
        }
      }
    }
    return null;
  };
  // Selisih di bawah seratus rupiah adalah pembulatan kasir
  const found = r.total ? (find(2, true) ?? find(2, false) ?? find(99, true) ?? find(99, false)) : null;
  if (found) return found;

  const [split] = splits;
  const { whole } = offsOf(split);
  const discount = Math.max(sum(real), r.discount) || sum([...minus, ...split.map((l) => l.price)]);
  const goods = plus.filter((l) => !split.includes(l));
  const items = priced(goods).find((list) => r.subtotal > 0 && near(goodsOf(list), r.subtotal)) ?? goods;
  const rest = { items, discount, tax: extra, total: r.total };
  if (!r.total) return { ...rest, confidence: 'rendah' };

  // Daftar barangnya tidak lengkap, tetapi subtotal atau uang tunainya masih bisa membuktikan totalnya
  const proofs = r.subtotal ? extras.flatMap((x) => [0, ...whole].map((d) => r.subtotal + x - d)) : [];
  if (paid) proofs.push(paid);
  if (proofs.some((v) => near(v, r.total))) return { ...rest, confidence: 'tinggi' };
  if (proofs.some((v) => Math.abs(v - r.total) < 100)) return { ...rest, confidence: 'sedang' };
  return { ...rest, confidence: r.subtotal || items.length ? 'rendah' : 'sedang' };
}

/* ------------------------------ rincian yang bisa diedit ------------------------------ */

/** Isi struk yang bisa dibetulkan pengguna. */
export interface ItemList {
  items: OcrLineItem[];
  discount: number;
  tax: number;
}

export const emptyItems = (): ItemList => ({ items: [], discount: 0, tax: 0 });
export const itemsTotal = ({ items, discount, tax }: ItemList) => Math.max(0, goodsOf(items) + tax - discount);

const rp = (value: number) => value.toLocaleString('id-ID');
const TAX_NAME = /^(ppn|pajak|pb ?1|tax|layanan|service)\b/i;

/**
 * Rincian disimpan sebagai satu teks: "2x Kopi (50.000), Diskon (-5.000)". Bila
 * tempatnya habis, barang terakhir digabung supaya jumlahnya tetap benar.
 */
export function writeItems({ items, discount, tax }: ItemList): string {
  // Kurung berisi angka di nama barang akan terbaca sebagai harganya
  const clean = (name: string) => name.replace(/\((-?[\d.]+)\)/g, '$1').replace(/\s+/g, ' ').trim() || 'Barang';
  const tail = [...(discount > 0 ? [`Diskon (-${rp(discount)})`] : []), ...(tax > 0 ? [`Pajak dan layanan (${rp(tax)})`] : [])];
  const kept = items.filter((i) => i.price > 0 || i.name.trim());
  const rows = kept.map((i) => `${i.qty || 1}x ${clean(i.name)} (${rp(i.price)})`);
  for (let shown = rows.length; shown >= 0; shown--) {
    const rest = kept.slice(shown);
    const more = rest.length ? [`1x ${rest.length} barang lainnya (${rp(goodsOf(rest))})`] : [];
    const text = [...rows.slice(0, shown), ...more, ...tail].join(', ');
    if (text.length <= BLUEPRINT_LIMITS.itemsSummaryMax) return text;
  }
  return '';
}

/** Kebalikan `writeItems`; null bila teksnya bukan daftar yang dikenal, misalnya catatan lama yang terpotong. */
export function readItems(text: string): ItemList | null {
  const list = emptyItems();
  if (!text.trim()) return list;
  const pattern = /\s*(?:(\d{1,3})x )?(.+?) \((-?)([\d.]+)\)(?:,|$)/y;
  let end = 0;
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    end = pattern.lastIndex;
    const value = Number(m[4].replace(/\./g, ''));
    if (m[3]) list.discount += value;
    else if (!m[1] && TAX_NAME.test(m[2])) list.tax += value;
    else list.items.push({ name: m[2], qty: Number(m[1] ?? 1) || 1, price: value });
  }
  return end > 0 && end >= text.trimEnd().length ? list : null;
}
