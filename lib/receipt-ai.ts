import { cleanAmount, cleanDate, cleanText } from './clean';
import { getTodayDateStr } from './dates';
import { normalizeDistrict } from './finance-utils';
import { settleReceipt, type Discount } from './receipt-sums';
import { isGrocer, receiptTitle, tidyCase } from './receipt-text';
import {
  BLUEPRINT_LIMITS,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type ExpenseCategory,
  type OcrReceiptResult,
  type PaymentMethod,
} from './types';

/** Angka dari jawaban AI: 12500, "12.500", "Rp 12.500,00", atau "12,500.00". */
export function rupiah(value: unknown): number {
  if (typeof value === 'number') return cleanAmount(Math.abs(value));
  if (typeof value !== 'string') return 0;
  return cleanAmount(value.replace(/[^\d.,]/g, '').replace(/[.,]\d{1,2}$/, '').replace(/[.,]/g, ''));
}

/** Sama, tetapi minusnya dipertahankan: -2000, "-2.000", "(2.000)". Akhiran ",-" hanya kebiasaan menulis harga. */
const signedRupiah = (value: unknown): number => {
  const minus = typeof value === 'number' ? value < 0 : typeof value === 'string' && /^[^\d]*[-−(][^\d]*\d|\d\s*-\s*$/.test(value);
  return minus ? -rupiah(value) : rupiah(value);
};

const text = (value: unknown, max: number) =>
  typeof value === 'string' || typeof value === 'number' ? cleanText(String(value).replace(/\s+/g, ' '), max) : '';

/** Tulisan struk biasanya huruf besar semua; yang sudah rapi dibiarkan. */
const name = (value: unknown, max: number) => {
  const raw = text(value, max);
  return raw && raw === raw.toUpperCase() ? tidyCase(raw) : raw;
};

/**
 * Isi belanjaan minimarket sering berupa makanan, lalu AI menganggapnya jajan dan anggaran Belanja Harian tidak
 * berkurang. Yang menentukan tokonya; tagihan yang dibayar di sana tetap tagihan.
 */
function categoryOf(raw: unknown, merchant: string): ExpenseCategory {
  const said = text(raw, 40).toLowerCase();
  const category = EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === said) ?? 'Lainnya';
  return ['Makanan & Minuman', 'Lainnya'].includes(category) && isGrocer(merchant) ? 'Belanja Harian' : category;
}

/** Merapikan jawaban AI menjadi isian yang sama dengan hasil Tesseract; null bila bukan struk. */
export function readAiReceipt(answer: unknown, now = new Date()): OcrReceiptResult | null {
  if (typeof answer !== 'object' || answer === null) return null;
  const raw = answer as Record<string, unknown>;
  const today = getTodayDateStr(now);

  const rows = (value: unknown) =>
    (Array.isArray(value) ? value : [])
      .slice(0, 80)
      .map((entry) => (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>);
  const lines = rows(raw.items)
    .map((item) => ({
      name: name(item.name, 80),
      qty: Math.min(999, Math.max(1, Math.round(Number(item.qty)) || 1)),
      price: signedRupiah(item.price),
    }))
    .filter((i) => i.name && i.price !== 0);
  const discounts: Discount[] = rows(raw.discounts).map((d) => ({ name: text(d.name, 80), amount: rupiah(d.amount) }));
  const merchant = name(raw.merchant, BLUEPRINT_LIMITS.merchantMax);
  if (!rupiah(raw.total) && !merchant && !lines.length) return null;

  // AI kadang salah menyalin dengan sangat yakin, jadi yang menentukan adalah hitungan di struknya
  const { items, discount, tax, total, confidence } = settleReceipt({
    lines,
    discounts,
    discount: rupiah(raw.discount),
    tax: rupiah(raw.tax),
    service: rupiah(raw.service),
    subtotal: rupiah(raw.subtotal),
    total: rupiah(raw.total),
    cash: rupiah(raw.cash),
    change: rupiah(raw.change),
  });
  const address = name(raw.address, BLUEPRINT_LIMITS.locationMax);
  // Tanggal yang belum terjadi atau terlalu lama pasti salah baca
  const read = cleanDate(raw.date);
  const oldest = `${now.getFullYear() - 10}${today.slice(4)}`;
  const date = read && read <= today && read >= oldest ? read : null;
  const time = /^([01]\d|2[0-3]):[0-5]\d/.exec(text(raw.time, 8))?.[0];
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const paymentMethod = PAYMENT_METHODS.find((m) => m === raw.paymentMethod) ?? ('Tunai' satisfies PaymentMethod);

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
    tax,
    discount,
    total,
    paymentMethod,
    category: categoryOf(raw.category, merchant),
    items,
    rawText: '',
    confidence,
    missing,
  };
}
