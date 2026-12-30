import { cleanRegion, isValidPoint } from './geo';
import { getTodayDateStr } from './dates';
import {
  BLUEPRINT_LIMITS,
  DISTRICTS,
  INCOME_CATEGORIES,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type OwnCategory,
  type TransactionItem,
} from './types';

/* Pembersih nilai dari form, berkas cadangan, dan cloud. Batasnya sama dengan aturan Firestore. */

export const cleanText = (value: unknown, max: number) => String(value ?? '').trim().slice(0, max).trim();

/** Bilangan bulat 0 sampai batas atas; yang bukan angka menjadi 0. */
export const cleanAmount = (value: unknown) =>
  Math.min(BLUEPRINT_LIMITS.amountMax, Math.max(0, Math.round(Number(value) || 0)));

export const cleanDate = (value: unknown): string | null =>
  typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value) ? value : null;

export const cleanTime = (value: unknown): string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : '12:00';

const oneOf = <T extends string>(options: readonly T[], value: unknown, fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;

export const isOwnCategory = (value: unknown): value is OwnCategory =>
  typeof value === 'string' && /^k[a-z0-9]{4,11}$/.test(value);

export type TransactionInput = Omit<TransactionItem, 'id' | 'ownerId'>;

/** Catatan yang pasti diterima aturan Firestore, dari form maupun berkas cadangan. */
export function cleanTransaction(id: string, ownerId: string, raw: Partial<TransactionInput>): TransactionItem {
  const type = raw.type === 'income' ? 'income' : 'expense';
  const region = cleanRegion(raw.region ?? '');
  const account = typeof raw.accountId === 'string' && /^[a-zA-Z0-9_-]{1,24}$/.test(raw.accountId) ? raw.accountId : '';
  return {
    id,
    ownerId,
    title: cleanText(raw.title, BLUEPRINT_LIMITS.titleMax) || 'Transaksi',
    merchant: cleanText(raw.merchant, BLUEPRINT_LIMITS.merchantMax) || 'Tanpa nama',
    type,
    amount: Math.max(1, cleanAmount(raw.amount)),
    // Kategori pemasukan pada pengeluaran (atau sebaliknya) tidak akan muncul di laporan mana pun
    category:
      type === 'expense' && isOwnCategory(raw.category)
        ? raw.category
        : oneOf<TransactionItem['category']>(type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES, raw.category, 'Lainnya'),
    paymentMethod: oneOf(PAYMENT_METHODS, raw.paymentMethod, 'Tunai'),
    location: cleanText(raw.location, BLUEPRINT_LIMITS.locationMax),
    district: oneOf(DISTRICTS, raw.district, 'Lainnya'),
    date: cleanDate(raw.date) ?? getTodayDateStr(),
    time: cleanTime(raw.time),
    notes: cleanText(raw.notes, BLUEPRINT_LIMITS.notesMax),
    receiptSource: oneOf(['manual', 'ocr', 'import'], raw.receiptSource, 'manual'),
    itemsSummary: cleanText(raw.itemsSummary, BLUEPRINT_LIMITS.itemsSummaryMax),
    ...(region ? { region } : {}),
    ...(isValidPoint(raw.lat, raw.lng) ? { lat: raw.lat, lng: raw.lng } : {}),
    ...(account ? { accountId: account } : {}),
  };
}
