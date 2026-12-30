import { accountBalances, goalTotal, overdraftOf, pocketBalances, pocketIdOf } from './accounts';
import { computeBudgetOverview, getMonthKey, untilToday } from './finance-utils';
import { NO_REGION, regionOf } from './geo';
import { wealthValueAt } from './insights';
import { readItems } from './receipt-sums';
import { readFacts, type FactKey, type MoneyFacts } from './money-type';
import {
  EXPENSE_CATEGORIES,
  ONLINE_REGION,
  type BudgetItem,
  type GoalItem,
  type TransactionItem,
  type WealthData,
} from './types';

/** Tiga bulan terakhir: cukup panjang untuk kebiasaan, cukup baru untuk keadaan sekarang. */
const WINDOW = 90;

// Dicari di perangkat; yang keluar dari sini hanya jumlahnya
const GIVING =
  /\b(sedekah|shodaqoh|sodaqoh|zakat|infa[qk]|wakaf|waqaf|donasi|sumbangan|santunan|kitabisa|persembahan|perpuluhan|kolekte|[qk]urban|kado|hadiah|hampers|angpa[ou]|traktir)\b/i;
const INVEST =
  /\b(reksa ?dana|saham|obligasi|sbn|crypto|kripto|bitcoin|emas|logam mulia|deposito|investasi|bareksa|ajaib|stockbit|pluang)\b/i;
const FAMILY =
  /\b(anak|istri|suami|orang ?tua|ortu|ibu|bapak|ayah|mama|papa|adik|kakak|keluarga|nenek|kakek|spp|sekolah|popok|pampers|susu (?:bayi|formula|anak)|mainan|daycare)\b/i;
const PROMO = /\b(diskon|discount|promo|cashback|voucher|kupon|potongan harga)\b/i;

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null);
const sum = (items: TransactionItem[]) => items.reduce((n, t) => n + t.amount, 0);

export interface MoneyRecords {
  transactions: TransactionItem[];
  budgets: BudgetItem[];
  goals: GoalItem[];
  wealth: WealthData;
}

/** Mengubah catatan menjadi angka kebiasaan. Data yang belum terjadi tidak ikut dihitung. */
export function collectFacts({ transactions, budgets, goals, wealth }: MoneyRecords, today: string): MoneyFacts {
  const now = dayNumber(today);
  const age = (t: { date: string }) => now - dayNumber(t.date);
  const recent = transactions.filter((t) => age(t) >= 0 && age(t) < WINDOW);
  const days = recent.length ? Math.max(...recent.map(age)) + 1 : 0;
  // Gaji di minggu pertama tidak boleh dikalikan empat, jadi paling sedikit dianggap sebulan
  const months = Math.max(days, 30) / 30;

  const incomes = recent.filter((t) => t.type === 'income');
  const expenses = recent.filter((t) => t.type === 'expense');
  const income = sum(incomes);
  const expense = sum(expenses);
  const of = (test: (t: TransactionItem) => boolean) => sum(expenses.filter(test));
  const about = (words: RegExp) => (t: TransactionItem) => words.test(`${t.title} ${t.notes}`);
  const aboutShop = (words: RegExp) => (t: TransactionItem) => words.test(`${t.title} ${t.merchant} ${t.notes}`);

  // Kategori buatan pengguna tidak ikut dikirim ke AI: namanya bisa memuat hal pribadi
  const spending = EXPENSE_CATEGORIES.map((category) => ({ category, total: of((t) => t.category === category) }));
  const total = (...names: string[]) => spending.reduce((n, c) => (names.includes(c.category) ? n + c.total : n), 0);
  const lifestyle = total('Makanan & Minuman', 'Hiburan');

  // Sewa dan tagihan besar tidak mencerminkan kebiasaan belanja
  const daily = expenses.filter((t) => t.category !== 'Tempat Tinggal' && t.category !== 'Tagihan & Utilitas');
  const weeks = Array.from({ length: Math.floor(days / 7) }, (_, i) => sum(daily.filter((t) => Math.floor(age(t) / 7) === i)));
  const weekly = weeks.reduce((n, w) => n + w, 0) / weeks.length;
  const swing =
    weeks.length >= 3 && weekly > 0
      ? (Math.sqrt(weeks.reduce((n, w) => n + (w - weekly) ** 2, 0) / weeks.length) / weekly) * 100
      : null;
  const half = days / 2;
  const later = sum(daily.filter((t) => age(t) < half));
  const earlier = sum(daily.filter((t) => age(t) >= half));

  const visits = new Map<string, number>();
  for (const t of expenses) visits.set(t.merchant.toLowerCase(), (visits.get(t.merchant.toLowerCase()) ?? 0) + 1);
  const regions = new Set(expenses.map(regionOf).filter((r) => r !== NO_REGION && r !== ONLINE_REGION));
  const isWeekend = (t: TransactionItem) => [0, 6].includes(new Date(`${t.date}T00:00:00Z`).getUTCDay());
  const hour = (t: TransactionItem) => Number(t.time.slice(0, 2));

  const periods = Array.from({ length: Math.max(1, Math.floor(days / 30)) }, (_, i) => {
    const inside = recent.filter((t) => Math.floor(age(t) / 30) === i);
    return {
      income: sum(inside.filter((t) => t.type === 'income')),
      expense: sum(inside.filter((t) => t.type === 'expense')),
    };
  }).reverse();

  const plan = computeBudgetOverview(budgets, untilToday(transactions, today), getMonthKey(today));
  const limits = new Map(plan.statuses.map((s) => [s.budget.category as string, s.budget.limitAmount]));
  const withinPlan = plan.statuses.reduce((n, s) => n + s.spent, 0);
  const goalTarget = goals.reduce((n, g) => n + g.targetAmount, 0);
  const pockets = pocketBalances(wealth.transfers, today);
  const dated = goals.filter((g) => g.deadline);
  const value = (kind: 'asset' | 'debt') =>
    wealth.items.filter((i) => i.kind === kind).map((i) => wealthValueAt(i, today)).filter((v) => v > 0);
  const debts = value('debt').reduce((n, v) => n + v, 0) + overdraftOf(accountBalances(wealth, transactions, today));

  const numbers: Record<FactKey, number | null> = {
    days,
    transactions: recent.length,
    recordedDays: share(new Set(recent.map((t) => t.date)).size, days),
    expensePerWeek: days ? expenses.length / (Math.max(days, 7) / 7) : null,
    detailed: share(recent.filter((t) => t.notes.trim() || t.itemsSummary).length, recent.length),
    income: income / months,
    expense: expense / months,
    savingsRate: income > 0 ? ((income - expense) / income) * 100 : null,
    investIncome: share(sum(incomes.filter((t) => t.category === 'Investasi & Bonus')), income),
    incomeSources: new Set(incomes.map((t) => t.merchant.toLowerCase())).size,
    surplusPeriods: share(periods.filter((p) => p.income >= p.expense).length, periods.length),
    needs: share(expense - lifestyle, expense),
    lifestyle: share(lifestyle, expense),
    fun: share(total('Hiburan'), expense),
    household: share(total('Tempat Tinggal', 'Tagihan & Utilitas', 'Pendidikan', 'Kesehatan'), expense),
    other: share(total('Lainnya'), expense),
    categories: expenses.length ? new Set(expenses.map((t) => t.category)).size : null,
    weekend: share(sum(daily.filter(isWeekend)), sum(daily)),
    late: share(expenses.filter((t) => hour(t) >= 21 || hour(t) < 4).length, expenses.length),
    swing,
    trend: days >= 28 && earlier > 0 ? ((later - earlier) / earlier) * 100 : null,
    places: expenses.length ? visits.size / months : null,
    newPlaces: share([...visits.values()].filter((n) => n === 1).length, visits.size),
    regions: regions.size,
    bills: expenses.filter((t) => t.category === 'Tempat Tinggal' || t.category === 'Tagihan & Utilitas').length / months,
    methods: new Set(expenses.map((t) => t.paymentMethod)).size,
    promos: expenses.filter((t) => aboutShop(PROMO)(t) || (readItems(t.itemsSummary)?.discount ?? 0) > 0).length,
    family: share(of(about(FAMILY)), expense),
    giving: share(of(aboutShop(GIVING)), expense),
    givingTimes: expenses.filter(aboutShop(GIVING)).length / months,
    invested: share(of(aboutShop(INVEST)), income),
    budgets: plan.statuses.length,
    budgetsKept: share(plan.statuses.filter((s) => s.remaining >= 0).length, plan.statuses.length),
    budgetUsed: share(withinPlan, plan.totalLimit),
    unplanned: share(of((t) => !limits.has(t.category)), expense),
    goals: goals.length,
    goalsDated: dated.length,
    goalsLong: dated.filter((g) => dayNumber(g.deadline) - now > 365).length,
    goalProgress: share(goals.reduce((n, g) => n + Math.min(goalTotal(g, pockets), g.targetAmount), 0), goalTarget),
    goalSize: expense > 0 ? goalTarget / (expense / months) : null,
    assets: value('asset').length,
    debt: share(debts, income / months),
    accounts: wealth.accounts.length,
    transfers: wealth.transfers.filter(
      (t) => !pocketIdOf(t.from) && !pocketIdOf(t.to) && age(t) >= 0 && age(t) < WINDOW
    ).length,
  };
  // Dibulatkan dengan cara yang sama seperti di server, supaya skornya persis sama
  return readFacts({
    ...numbers,
    periods,
    spending: spending
      .filter((c) => c.total > 0 || limits.has(c.category))
      .map((c) => ({ category: c.category, monthly: c.total / months, limit: limits.get(c.category) ?? null })),
  })!;
}
