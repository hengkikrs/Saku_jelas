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

/**
 * Titik ribuan yang disalin AI sebagai koma desimal: 12.5 maksudnya 12.500. Dikenali bila semua angkanya di bawah
 * seribu dan ada yang berkoma, karena rupiah tidak punya pecahan.
 */
function inThousands(values: unknown[]): boolean {
  const numbers = values.filter((v): v is number => typeof v === 'number');
  return numbers.every((n) => Math.abs(n) < 1000) && numbers.some((n) => !Number.isInteger(n));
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
  const sums = [raw.total, raw.subtotal, raw.discount, raw.tax, raw.service, raw.cash, raw.change];
  const scale = inThousands([...sums, ...rows(raw.items).map((i) => i.price), ...rows(raw.discounts).map((d) => d.amount)]) ? 1000 : 1;
  const money = (value: unknown) => (typeof value === 'number' ? value * scale : value);
  const lines = rows(raw.items)
    .map((item) => ({
      name: name(item.name, 80),
      qty: Math.min(999, Math.max(1, Math.round(Number(item.qty)) || 1)),
      price: signedRupiah(money(item.price)),
    }))
    .filter((i) => i.name && i.price !== 0);
  const discounts: Discount[] = rows(raw.discounts).map((d) => ({ name: text(d.name, 80), amount: rupiah(money(d.amount)) }));
  const merchant = name(raw.merchant, BLUEPRINT_LIMITS.merchantMax);
  if (!rupiah(raw.total) && !merchant && !lines.length) return null;

  // AI kadang salah menyalin dengan sangat yakin, jadi yang menentukan adalah hitungan di struknya
  const { items, discount, tax, total, confidence } = settleReceipt({
    lines,
    discounts,
    discount: rupiah(money(raw.discount)),
    tax: rupiah(money(raw.tax)),
    service: rupiah(money(raw.service)),
    subtotal: rupiah(money(raw.subtotal)),
    total: rupiah(money(raw.total)),
    cash: rupiah(money(raw.cash)),
    change: rupiah(money(raw.change)),
  });
  const address = name(raw.address, BLUEPRINT_LIMITS.locationMax);
  // Tanggal yang belum terjadi, terlalu lama, atau tidak ada di kalender pasti salah baca
  const read = cleanDate(raw.date);
  const oldest = `${now.getFullYear() - 10}${today.slice(4)}`;
  const real = read !== null && getTodayDateStr(new Date(`${read}T12:00`)) === read;
  const date = real && read <= today && read >= oldest ? read : null;
  // Jam dengan AM atau PM dianggap tidak terbaca daripada salah setengah hari
  const time = /^([01]?\d|2[0-3])[:.]([0-5]\d)(?!\d|.*[ap]\.?m)/i.exec(text(raw.time, 14))?.slice(1).join(':').padStart(5, '0');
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
