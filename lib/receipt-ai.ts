import { cleanAmount, cleanDate, cleanText } from './clean';
import { getTodayDateStr } from './dates';
import { normalizeDistrict } from './finance-utils';
import { receiptTitle, tidyCase } from './receipt-text';
import {
  BLUEPRINT_LIMITS,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type ExpenseCategory,
  type OcrLineItem,
  type OcrReceiptResult,
  type PaymentMethod,
} from './types';

/** Angka dari jawaban AI: 12500, "12.500", "Rp 12.500,00", atau "12,500.00". */
export function rupiah(value: unknown): number {
  if (typeof value === 'number') return cleanAmount(Math.abs(value));
  if (typeof value !== 'string') return 0;
  return cleanAmount(value.replace(/[^\d.,]/g, '').replace(/[.,]\d{1,2}$/, '').replace(/[.,]/g, ''));
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' || typeof value === 'number' ? cleanText(String(value).replace(/\s+/g, ' '), max) : '';

/** Tulisan struk biasanya huruf besar semua; yang sudah rapi dibiarkan. */
const name = (value: unknown, max: number) => {
  const raw = text(value, max);
  return raw && raw === raw.toUpperCase() ? tidyCase(raw) : raw;
};

const near = (a: number, b: number) => a > 0 && Math.abs(a - b) <= 2;

/**
 * Seberapa bisa totalnya dipercaya. AI kadang salah menyalin angka dengan sangat yakin,
 * jadi yang dinilai adalah hitungan di struknya, bukan keyakinan AI sendiri.
 */
export function checkTotal(r: {
  total: number;
  subtotal: number;
  tax: number;
  service: number;
  discount: number;
  cash: number;
  change: number;
  goods: number;
}): 'tinggi' | 'sedang' | 'rendah' {
  if (!r.total) return 'rendah';
  const bases = [r.subtotal, r.goods].filter((v) => v > 0);
  const extra = r.tax + r.service;
  // Pajak dan diskon bisa sudah termasuk di harga barangnya
  const sums = bases.flatMap((v) => [v, v + extra, v - r.discount, v + extra - r.discount]);
  if (r.cash > 0 && r.cash >= r.change) sums.push(r.cash - r.change);
  if (sums.some((v) => near(v, r.total))) return 'tinggi';
  // Pembulatan kasir ke ratusan terdekat
  if (sums.some((v) => Math.abs(v - r.total) < 100)) return 'sedang';
  return bases.length ? 'rendah' : 'sedang';
}

/** Merapikan jawaban AI menjadi isian yang sama dengan hasil Tesseract; null bila bukan struk. */
export function readAiReceipt(answer: unknown, now = new Date()): OcrReceiptResult | null {
  if (typeof answer !== 'object' || answer === null) return null;
  const raw = answer as Record<string, unknown>;
  const today = getTodayDateStr(now);

  let items: OcrLineItem[] = (Array.isArray(raw.items) ? raw.items : [])
    .slice(0, 80)
    .map((entry) => {
      const item = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
      return {
        name: name(item.name, 80),
        qty: Math.min(999, Math.max(1, Math.round(Number(item.qty)) || 1)),
        price: rupiah(item.price),
      };
    })
    .filter((i) => i.name && i.price > 0);

  const cash = rupiah(raw.cash);
  const change = rupiah(raw.change);
  let total = rupiah(raw.total);
  const merchant = name(raw.merchant, BLUEPRINT_LIMITS.merchantMax);
  if (!total && !merchant && !items.length) return null;

  const tax = rupiah(raw.tax);
  const service = rupiah(raw.service);
  const discount = rupiah(raw.discount);
  const subtotal = rupiah(raw.subtotal);
  // Harga satuan yang tertulis sebagai harga baris: ketahuan dari jumlahnya
  const sumOf = (list: OcrLineItem[]) => list.reduce((sum, i) => sum + i.price, 0);
  const multiplied = items.map((i) => ({ ...i, price: i.price * i.qty }));
  const goods = subtotal || total;
  if (!near(sumOf(items), goods) && near(sumOf(multiplied), goods)) items = multiplied;
  const sums = { subtotal, tax, service, discount, goods: sumOf(items) };
  // Yang disalin AI kadang uang tunainya. Hanya diganti bila hitungan barangnya memang
  // menunjuk ke tunai dikurangi kembalian: angka tunai dan kembaliannya juga bisa salah salin.
  const paid = cash - change;
  const adds = (value: number) => checkTotal({ ...sums, total: value, cash: 0, change: 0 }) === 'tinggi';
  if (total && total === cash && change > 0 && paid > 0 && !adds(total) && adds(paid)) total = paid;
  const address = name(raw.address, BLUEPRINT_LIMITS.locationMax);
  // Tanggal yang belum terjadi atau terlalu lama pasti salah baca
  const read = cleanDate(raw.date);
  const oldest = `${now.getFullYear() - 10}${today.slice(4)}`;
  const date = read && read <= today && read >= oldest ? read : null;
  const time = /^([01]\d|2[0-3]):[0-5]\d/.exec(text(raw.time, 8))?.[0];
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const paymentMethod = PAYMENT_METHODS.find((m) => m === raw.paymentMethod) ?? ('Tunai' satisfies PaymentMethod);
  const category = EXPENSE_CATEGORIES.find((c) => c === raw.category) ?? ('Lainnya' satisfies ExpenseCategory);

  const missing: OcrReceiptResult['missing'] = [];
  if (!total) missing.push('total');
  if (!merchant) missing.push('merchant');
  if (!date) missing.push('date');

  return {
    merchant,
    title: receiptTitle(items, merchant, paymentMethod).slice(0, BLUEPRINT_LIMITS.titleMax),
    location: address,
    address,
    district: normalizeDistrict(address || merchant),
    date: date ?? today,
    time: time ?? (date && date !== today ? '12:00' : clock),
    subtotal: subtotal || total,
    tax: tax + service,
    discount,
    total,
    paymentMethod,
    category,
    items,
    rawText: '',
    confidence: checkTotal({ ...sums, total, cash, change }),
    missing,
  };
}
