import type { CategoryBook } from './categories';
import { getTodayDateStr } from './dates';
import { computeBudgetStatuses, formatDateId, formatRupiah, getMonthKey, untilToday } from './finance-utils';
import type { BudgetItem, Category, TransactionItem } from './types';

export interface BudgetEffect {
  /** Ditampilkan sebelum disimpan */
  before: string;
  /** Ditampilkan setelah tersimpan */
  after: string;
  /** Anggaran bulan ini tidak berubah karena tanggal catatannya */
  elsewhere: boolean;
}

/** Anggaran mana yang berkurang karena sebuah pengeluaran baru, dan tinggal berapa. */
export function budgetEffect(
  {
    budgets,
    transactions,
    book,
    today = getTodayDateStr(),
  }: { budgets: BudgetItem[]; transactions: TransactionItem[]; book: CategoryBook; today?: string },
  { category, amount, date }: { category: Category; amount: number; date: string }
): BudgetEffect {
  const name = book.name(category);
  const month = getMonthKey(date);
  const plan = computeBudgetStatuses(budgets, untilToday(transactions, today), month).find((s) => s.budget.category === category);

  if (date <= today && month !== getMonthKey(today)) {
    const counted = formatDateId(`${month}-01`, 'long').slice(2);
    return {
      before: `Tanggal struknya ${formatDateId(date, 'long')}, jadi dihitung di ${counted} dan anggaran bulan ini tidak berkurang. Ubah tanggalnya bila ingin dihitung bulan ini.`,
      after: `Dihitung di ${counted}, jadi anggaran bulan ini tidak berkurang.`,
      elsewhere: true,
    };
  }
  if (!plan) {
    const none = `${name} belum punya batas anggaran`;
    return { before: `${none}, jadi hanya tercatat sebagai pengeluaran.`, after: `${none}.`, elsewhere: false };
  }
  if (date > today) {
    const when = `baru berkurang pada ${formatDateId(date, 'long')}`;
    return {
      before: `Tanggalnya belum tiba, jadi anggaran ${name} ${when}.`,
      after: `Anggaran ${name} ${when}.`,
      elsewhere: true,
    };
  }

  const budget = `nggaran ${name} bulan ini`;
  const [now, next] = [plan.remaining, plan.remaining - amount];
  const over = `A${budget} sudah lewat`;
  return {
    before:
      next >= 0
        ? `Mengurangi a${budget}, dari sisa ${formatRupiah(now)} menjadi ${formatRupiah(next)}.`
        : now >= 0
          ? `A${budget} tinggal ${formatRupiah(now)}, jadi belanja ini melewatinya ${formatRupiah(-next)}.`
          : `${over} ${formatRupiah(-now)}, dan dengan belanja ini menjadi ${formatRupiah(-next)}.`,
    after: next >= 0 ? `Sisa a${budget} ${formatRupiah(next)}.` : `${over} ${formatRupiah(-next)}.`,
    elsewhere: false,
  };
}
