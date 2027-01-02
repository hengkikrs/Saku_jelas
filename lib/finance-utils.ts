import { accountOf, transferKind, transferLabel, type Places } from './accounts';
import { getTodayDateStr } from './dates';
import { regionOf } from './geo';
import {
  type AccountItem,
  type BudgetItem,
  type Category,
  type District,
  type PaymentMethod,
  type DateRange,
  type PeriodFilter,
  type TransactionItem,
  type TransactionType,
  type TransferItem,
} from './types';

export { getTodayDateStr };

/** Isi kolom uang saat diketik: hanya angka, dan tampil dengan titik ribuan. */
export const digitsOnly = (text: string): string => text.replace(/[^\d]/g, '').slice(0, 12);
export const groupDigits = (digits: string): string => (digits ? Number(digits).toLocaleString('id-ID') : '');

export function formatRupiah(amount: number, compact = false): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safeAmount);
  const sign = safeAmount < 0 ? '-' : '';

  // Satuannya dipilih dari angka yang sudah dibulatkan, supaya tidak pernah tertulis "1000rb"
  if (compact) {
    if (abs >= 999_950_000) {
      return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace('.', ',')}M`;
    }
    if (abs >= 999_500) {
      return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace('.', ',')}jt`;
    }
    if (abs >= 1_000) {
      return `${sign}Rp ${Math.round(abs / 1_000)}rb`;
    }
  }

  const formatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(Math.round(abs));
  return `${sign}Rp ${formatted}`;
}

export function formatDateId(dateStr: string, style: 'short' | 'long' = 'short'): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const monthsShort = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];
  const monthsLong = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const monthName = style === 'long' ? monthsLong[m - 1] : monthsShort[m - 1];
  return `${d} ${monthName} ${y}`;
}

export function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];
  return `${months[m - 1]} ${y}`;
}

export function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function getCurrentMonthKey(refDate = new Date()): string {
  const y = refDate.getFullYear();
  const m = String(refDate.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Catatan yang tanggalnya sudah tiba. Semua jumlah uang memakai aturan ini, sama seperti
 * saldo akun; catatan bertanggal nanti hanya tampil di daftar transaksi dan kalender.
 */
export function untilToday<T extends { date: string }>(list: T[], today = getTodayDateStr()): T[] {
  return list.filter((t) => t.date <= today);
}

/** "1–15 Des 2026", "28 Nov – 5 Des 2026": bulan dan tahun yang sama tidak ditulis dua kali. */
export function formatDateRange({ from, to }: DateRange): string {
  const end = formatDateId(to);
  if (from === to) return end;
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${end}`;
  const start = formatDateId(from);
  return `${from.slice(0, 4) === to.slice(0, 4) ? start.slice(0, -5) : start} – ${end}`;
}

const PRESET_TEXT = {
  '1d': 'hari ini',
  '7d': '7 hari terakhir',
  '1m': '30 hari terakhir',
  '3m': '3 bulan terakhir',
  all: 'sejak catatan pertama',
};

/** Nama rentang untuk judul, supaya jelas angka mana yang mengikuti filter periode. */
export const periodText = (period: PeriodFilter): string =>
  typeof period === 'string' ? PRESET_TEXT[period] : formatDateRange(period);

/** Pilihan cepat selalu berakhir hari ini. "7 hari" adalah hari ini dan enam hari sebelumnya, begitu juga "30 hari". */
export function periodRange(period: Exclude<PeriodFilter, 'all'>, today = getTodayDateStr()): DateRange {
  if (typeof period !== 'string') return period;
  const [y, m, d] = today.split('-').map(Number);
  // Tiga bulan kalender penuh, supaya selalu memuat tiga kali gajian
  const first =
    period === '3m'
      ? new Date(y, m - 4, Math.min(d, new Date(y, m - 3, 0).getDate()) + 1)
      : new Date(y, m - 1, d - { '1d': 0, '7d': 6, '1m': 29 }[period]);
  return { from: getTodayDateStr(first), to: today };
}

/** Catatan yang dijumlahkan, jadi hanya yang tanggalnya sudah tiba. */
export function filterByPeriod<T extends { date: string }>(
  transactions: T[],
  period: PeriodFilter,
  today = getTodayDateStr()
): T[] {
  const past = untilToday(transactions, today);
  if (period === 'all') return past;
  const { from, to } = periodRange(period, today);
  return past.filter((t) => t.date >= from && t.date <= to);
}

/**
 * Isi daftar transaksi: rentang panjang juga memuat catatan bertanggal nanti, supaya tetap bisa dicari.
 * Tanggal pilihan sendiri memuat persis yang diminta.
 */
export function listForPeriod<T extends { date: string }>(list: T[], period: PeriodFilter, today = getTodayDateStr()): T[] {
  const short = period === '1d' || period === '7d';
  const later = (date: string) => date > today && !short && (typeof period === 'string' || (date >= period.from && date <= period.to));
  return [...list.filter((t) => later(t.date)), ...filterByPeriod(list, period, today)];
}

/** Persen bulat yang jumlahnya selalu 100: sisa pembulatan diberikan ke pecahan terbesar. */
export function wholeShares(amounts: number[]): number[] {
  const total = amounts.reduce((sum, a) => sum + a, 0);
  if (total <= 0) return amounts.map(() => 0);
  const exact = amounts.map((a) => (a / total) * 100);
  const shares = exact.map(Math.floor);
  const left = 100 - shares.reduce((sum, s) => sum + s, 0);
  const byFraction = exact.map((e, i) => i).sort((a, b) => exact[b] - shares[b] - (exact[a] - shares[a]));
  for (const i of byFraction.slice(0, left)) shares[i] += 1;
  return shares;
}

export interface FinancialSummary {
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  savingsRate: number; // 0..100 (or negative if overspent)
  transactionCount: number;
  expenseCount: number;
  topCategory: { category: Category; amount: number } | null;
  topDistrict: { district: string; amount: number; count: number } | null;
  topMerchant: { merchant: string; amount: number; count: number } | null;
}

export function computeSummary(transactions: TransactionItem[]): FinancialSummary {
  let totalIncome = 0;
  let totalExpense = 0;
  let expenseCount = 0;

  const byCat = new Map<Category, number>();
  const byDistrict = new Map<string, { amount: number; count: number }>();
  const byMerchant = new Map<string, { amount: number; count: number }>();

  for (const t of transactions) {
    if (t.type === 'income') {
      totalIncome += t.amount;
    } else {
      totalExpense += t.amount;
      expenseCount += 1;
      byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
      const region = regionOf(t);
      const prevD = byDistrict.get(region) ?? { amount: 0, count: 0 };
      byDistrict.set(region, {
        amount: prevD.amount + t.amount,
        count: prevD.count + 1,
      });
      const prevM = byMerchant.get(t.merchant) ?? { amount: 0, count: 0 };
      byMerchant.set(t.merchant, {
        amount: prevM.amount + t.amount,
        count: prevM.count + 1,
      });
    }
  }

  const netBalance = totalIncome - totalExpense;
  const savingsRate =
    totalIncome > 0 ? Math.round(((totalIncome - totalExpense) / totalIncome) * 100) : 0;

  let topCategory: FinancialSummary['topCategory'] = null;
  for (const [category, amount] of byCat.entries()) {
    if (!topCategory || amount > topCategory.amount) {
      topCategory = { category, amount };
    }
  }

  let topDistrict: FinancialSummary['topDistrict'] = null;
  for (const [district, stats] of byDistrict.entries()) {
    if (!topDistrict || stats.amount > topDistrict.amount) {
      topDistrict = { district, ...stats };
    }
  }

  let topMerchant: FinancialSummary['topMerchant'] = null;
  for (const [merchant, stats] of byMerchant.entries()) {
    if (!topMerchant || stats.amount > topMerchant.amount) {
      topMerchant = { merchant, ...stats };
    }
  }

  return {
    totalIncome,
    totalExpense,
    netBalance,
    savingsRate,
    transactionCount: transactions.length,
    expenseCount,
    topCategory,
    topDistrict,
    topMerchant,
  };
}

export interface MonthlyTrendPoint {
  month: string;
  label: string;
  income: number;
  expense: number;
  net: number;
}

export function computeMonthlyTrend(transactions: TransactionItem[]): MonthlyTrendPoint[] {
  const map = new Map<string, { income: number; expense: number }>();

  for (const t of transactions) {
    const mk = getMonthKey(t.date);
    const prev = map.get(mk) ?? { income: 0, expense: 0 };
    if (t.type === 'income') prev.income += t.amount;
    else prev.expense += t.amount;
    map.set(mk, prev);
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, val]) => ({
      month,
      label: formatMonthLabel(month),
      income: val.income,
      expense: val.expense,
      net: val.income - val.expense,
    }));
}

export interface CategoryBreakdownItem {
  category: Category;
  amount: number;
  count: number;
  percentage: number;
}

export function computeCategoryBreakdown(
  transactions: TransactionItem[]
): CategoryBreakdownItem[] {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const map = new Map<Category, { amount: number; count: number }>();

  for (const t of expenses) {
    const prev = map.get(t.category) ?? { amount: 0, count: 0 };
    map.set(t.category, { amount: prev.amount + t.amount, count: prev.count + 1 });
  }

  const sorted = [...map.entries()].sort((a, b) => b[1].amount - a[1].amount);
  const shares = wholeShares(sorted.map(([, v]) => v.amount));
  return sorted.map(([category, v], i) => ({ category, ...v, percentage: shares[i] }));
}

export interface RegionHeatmapItem {
  region: string;
  amount: number;
  count: number;
  intensity: number; // 0..1
}

/** Wilayah yang ada di catatan, urut dari jumlah uang terbesar. */
export function computeRegionHeatmap(
  transactions: TransactionItem[],
  type: TransactionType = 'expense'
): RegionHeatmapItem[] {
  const stats = new Map<string, { amount: number; count: number }>();
  for (const t of transactions) {
    if (t.type !== type) continue;
    const region = regionOf(t);
    const prev = stats.get(region) ?? { amount: 0, count: 0 };
    stats.set(region, { amount: prev.amount + t.amount, count: prev.count + 1 });
  }
  const max = Math.max(0, ...[...stats.values()].map((s) => s.amount));
  return [...stats.entries()]
    .map(([region, s]) => ({ region, ...s, intensity: max > 0 ? s.amount / max : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

export const DAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;
export const HOUR_BLOCKS = [
  { key: '00-06', label: '00–06', start: 0, end: 5 },
  { key: '06-09', label: '06–09', start: 6, end: 8 },
  { key: '09-12', label: '09–12', start: 9, end: 11 },
  { key: '12-15', label: '12–15', start: 12, end: 14 },
  { key: '15-18', label: '15–18', start: 15, end: 17 },
  { key: '18-21', label: '18–21', start: 18, end: 20 },
  { key: '21-24', label: '21–24', start: 21, end: 23 },
] as const;

export interface TimeHeatmapCell {
  dayIndex: number; // 0=Mon..6=Sun
  blockIndex: number;
  amount: number;
  count: number;
  intensity: number;
}

export function computeTimeHeatmap(
  transactions: TransactionItem[],
  type: TransactionType = 'expense'
): TimeHeatmapCell[] {
  const matching = transactions.filter((t) => t.type === type);
  const grid: { amount: number; count: number }[][] = Array.from({ length: 7 }, () =>
    Array.from({ length: HOUR_BLOCKS.length }, () => ({ amount: 0, count: 0 }))
  );

  for (const t of matching) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date)) continue;
    const jsDay = new Date(`${t.date}T12:00:00`).getDay(); // 0=Sun..6=Sat
    const dayIndex = jsDay === 0 ? 6 : jsDay - 1; // 0=Mon..6=Sun
    const hour = Number.parseInt(t.time.split(':')[0] ?? '12', 10);
    const blockIndex = HOUR_BLOCKS.findIndex((b) => hour >= b.start && hour <= b.end);
    if (blockIndex >= 0) {
      grid[dayIndex][blockIndex].amount += t.amount;
      grid[dayIndex][blockIndex].count += 1;
    }
  }

  let maxAmount = 0;
  for (const row of grid) {
    for (const cell of row) {
      if (cell.amount > maxAmount) maxAmount = cell.amount;
    }
  }

  const cells: TimeHeatmapCell[] = [];
  for (let d = 0; d < 7; d++) {
    for (let b = 0; b < HOUR_BLOCKS.length; b++) {
      const cell = grid[d][b];
      cells.push({
        dayIndex: d,
        blockIndex: b,
        amount: cell.amount,
        count: cell.count,
        intensity: maxAmount > 0 ? cell.amount / maxAmount : 0,
      });
    }
  }
  return cells;
}

export interface MatrixHeatmapRow {
  type: TransactionType;
  category: Category;
  cells: {
    region: string;
    amount: number;
    count: number;
    intensity: number;
  }[];
  total: number;
}

/** Kategori x wilayah. Skala warna uang masuk dan keluar dihitung terpisah. */
export function computeCategoryRegionMatrix(
  transactions: TransactionItem[],
  topRegions = 6
): { regions: string[]; rows: MatrixHeatmapRow[] } {
  const share = new Map<string, number>();
  for (const type of ['expense', 'income'] as const) {
    for (const r of computeRegionHeatmap(transactions, type)) {
      share.set(r.region, Math.max(share.get(r.region) ?? 0, r.intensity));
    }
  }
  const regions = [...share.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, topRegions)
    .map(([region]) => region);

  const sums = new Map<string, { amount: number; count: number }>();
  const totals = new Map<string, number>();
  for (const t of transactions) {
    const row = `${t.type}|${t.category}`;
    totals.set(row, (totals.get(row) ?? 0) + t.amount);
    const key = `${row}|${regionOf(t)}`;
    const prev = sums.get(key) ?? { amount: 0, count: 0 };
    sums.set(key, { amount: prev.amount + t.amount, count: prev.count + 1 });
  }

  const rows = (['income', 'expense'] as const).flatMap((type) => {
    const used = transactions.filter((t) => t.type === type).map((t) => t.category);
    const list = [...new Set(used)].map((category) => ({
      type,
      category,
      total: totals.get(`${type}|${category}`)!,
      cells: regions.map((region) => ({
        region,
        intensity: 0,
        ...(sums.get(`${type}|${category}|${region}`) ?? { amount: 0, count: 0 }),
      })),
    }));
    const max = Math.max(0, ...list.flatMap((r) => r.cells.map((c) => c.amount)));
    for (const row of list) for (const cell of row.cells) cell.intensity = max > 0 ? cell.amount / max : 0;
    return list.sort((a, b) => b.total - a.total);
  });

  return { regions, rows };
}

export interface MerchantStatsItem {
  type: TransactionType;
  merchant: string;
  amount: number;
  count: number;
  region: string;
  intensity: number;
}

export function computeMerchantStats(
  transactions: TransactionItem[],
  type: TransactionType = 'expense',
  limit = 10
): MerchantStatsItem[] {
  const map = new Map<string, { amount: number; count: number; region: string; lastDate: string }>();
  for (const t of transactions) {
    if (t.type !== type) continue;
    const prev = map.get(t.merchant) ?? { amount: 0, count: 0, region: '', lastDate: '' };
    const newer = t.date >= prev.lastDate;
    map.set(t.merchant, {
      amount: prev.amount + t.amount,
      count: prev.count + 1,
      region: newer ? regionOf(t) : prev.region,
      lastDate: newer ? t.date : prev.lastDate,
    });
  }
  const sorted = [...map.entries()]
    .map(([merchant, { amount, count, region }]) => ({ type, merchant, amount, count, region }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, limit);
  const max = sorted[0]?.amount ?? 0;
  return sorted.map((s) => ({ ...s, intensity: max > 0 ? s.amount / max : 0 }));
}

export interface PaymentMethodStat {
  method: PaymentMethod;
  amount: number;
  count: number;
  percentage: number;
}

export function computePaymentMethodBreakdown(
  transactions: TransactionItem[]
): PaymentMethodStat[] {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const map = new Map<PaymentMethod, { amount: number; count: number }>();

  for (const t of expenses) {
    const prev = map.get(t.paymentMethod) ?? { amount: 0, count: 0 };
    map.set(t.paymentMethod, { amount: prev.amount + t.amount, count: prev.count + 1 });
  }

  const sorted = [...map.entries()].sort((a, b) => b[1].amount - a[1].amount);
  const shares = wholeShares(sorted.map(([, v]) => v.amount));
  return sorted.map(([method, v], i) => ({ method, ...v, percentage: shares[i] }));
}

export interface BudgetStatus {
  budget: BudgetItem;
  spent: number;
  remaining: number;
  percentage: number;
  status: 'safe' | 'warning' | 'exceeded';
}

/** Batas yang berlaku pada bulan itu: tanpa batas baru, batas terakhir sebelumnya tetap dipakai. */
export function budgetsForMonth(budgets: BudgetItem[], monthKey: string): BudgetItem[] {
  const latest = new Map<string, BudgetItem>();
  for (const b of budgets) {
    if (b.month > monthKey) continue;
    const prev = latest.get(b.category);
    if (!prev || b.month >= prev.month) latest.set(b.category, b);
  }
  return [...latest.values()];
}

export function computeBudgetStatuses(
  budgets: BudgetItem[],
  transactions: TransactionItem[],
  monthKey: string
): BudgetStatus[] {
  const spentByCategory = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== 'expense') continue;
    if (getMonthKey(t.date) !== monthKey) continue;
    spentByCategory.set(t.category, (spentByCategory.get(t.category) ?? 0) + t.amount);
  }

  return budgetsForMonth(budgets, monthKey)
    .map((budget) => {
      const spent = spentByCategory.get(budget.category) ?? 0;
      const remaining = budget.limitAmount - spent;
      const percentage =
        budget.limitAmount > 0 ? Math.round((spent / budget.limitAmount) * 100) : 0;
      const status: BudgetStatus['status'] =
        remaining < 0 ? 'exceeded' : percentage >= 80 ? 'warning' : 'safe';
      return { budget, spent, remaining, percentage, status };
    })
    .sort((a, b) => b.percentage - a.percentage);
}

export interface BudgetOverview {
  statuses: BudgetStatus[];
  /** Kategori yang sudah dibelanjakan tetapi belum punya batas, terbesar lebih dulu */
  unbudgeted: { category: Category; spent: number }[];
  totalLimit: number;
  /** Semua pengeluaran bulan itu, termasuk kategori tanpa batas */
  totalSpent: number;
  remaining: number;
}

export function computeBudgetOverview(
  budgets: BudgetItem[],
  transactions: TransactionItem[],
  monthKey: string
): BudgetOverview {
  const statuses = computeBudgetStatuses(budgets, transactions, monthKey);
  const month = transactions.filter((t) => t.type === 'expense' && getMonthKey(t.date) === monthKey);
  const unbudgeted = [...new Set(month.map((t) => t.category))]
    .filter((c) => !statuses.some((s) => s.budget.category === c))
    .map((category) => ({
      category,
      spent: month.reduce((sum, t) => (t.category === category ? sum + t.amount : sum), 0),
    }))
    .sort((a, b) => b.spent - a.spent);
  const totalLimit = statuses.reduce((sum, s) => sum + s.budget.limitAmount, 0);
  const totalSpent = month.reduce((sum, t) => sum + t.amount, 0);
  return { statuses, unbudgeted, totalLimit, totalSpent, remaining: totalLimit - totalSpent };
}

export function normalizeDistrict(raw: string): District {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('jakarta selatan') || lower.includes('kemang') || lower.includes('senopati') || lower.includes('blok m') || lower.includes('kuningan') || lower.includes('pondok indah') || lower.includes('scbd') || lower.includes('tebet') || lower.includes('cilandak')) {
    return 'Jakarta Selatan';
  }
  if (lower.includes('jakarta pusat') || lower.includes('menteng') || lower.includes('sabang') || lower.includes('sudirman') || lower.includes('thamrin') || lower.includes('grand indonesia') || lower.includes('senayan') || lower.includes('tanah abang')) {
    return 'Jakarta Pusat';
  }
  if (lower.includes('jakarta barat') || lower.includes('grogol') || lower.includes('puri') || lower.includes('central park') || lower.includes('kebon jeruk') || lower.includes('taman anggrek')) {
    return 'Jakarta Barat';
  }
  if (lower.includes('jakarta timur') || lower.includes('rawamangun') || lower.includes('kelapa') || lower.includes('cawang') || lower.includes('jati')) {
    return 'Jakarta Timur';
  }
  if (lower.includes('jakarta utara') || lower.includes('kelapa gading') || lower.includes('pik') || lower.includes('pantai indah') || lower.includes('sunter') || lower.includes('pluit')) {
    return 'Jakarta Utara';
  }
  if (lower.includes('tangerang') || lower.includes('bsd') || lower.includes('bintaro') || lower.includes('alam sutera') || lower.includes('serpong') || lower.includes('karawaci')) {
    return 'Tangerang & BSD';
  }
  if (lower.includes('bekasi') || lower.includes('depok') || lower.includes('margonda') || lower.includes('summarecon')) {
    return 'Bekasi & Depok';
  }
  if (lower.includes('bandung') || lower.includes('dago') || lower.includes('braga') || lower.includes('riau')) {
    return 'Bandung';
  }
  if (lower.includes('surabaya') || lower.includes('tunjungan') || lower.includes('gubeng')) {
    return 'Surabaya';
  }
  if (lower.includes('online') || lower.includes('tokopedia') || lower.includes('shopee') || lower.includes('gofood') || lower.includes('grab') || lower.includes('digital') || lower.includes('aplikasi') || lower.includes('web')) {
    return 'Online & Digital';
  }
  return 'Lainnya';
}

export function sanitizeCsvCell(value: string | number): string {
  // Angka asli tidak bisa berisi rumus, dan lintang selatan memang diawali tanda minus
  if (typeof value === 'number') return `"${value}"`;
  const str = String(value ?? '');
  const escaped = str.replace(/"/g, '""');
  const trimmed = /^[=+\-@\t\r]/.test(escaped) ? `'${escaped}` : escaped;
  return `"${trimmed}"`;
}

/**
 * `places` memberi nama akun dan kantong; `transfers` ditulis sebagai baris bertipe Transfer.
 * Excel berbahasa Indonesia memisahkan kolom dengan titik koma dan mengenali UTF-8 dari penanda di awal berkas.
 */
export function buildTransactionsCsv(
  transactions: TransactionItem[],
  places: Places = { accounts: [], goals: [] },
  transfers: TransferItem[] = [],
  categoryName: (id: Category) => string = (id) => id
): string {
  const headers = [
    'Tanggal',
    'Jam',
    'Tipe',
    'Judul',
    'Merchant',
    'Kategori',
    'Metode Pembayaran',
    'Akun',
    'Wilayah',
    'Lokasi',
    'Latitude',
    'Longitude',
    'Nominal (IDR)',
    'Sumber',
    'Catatan',
    'Rincian Item',
  ];
  const rows = [
    ...transactions.map((t) => [
      t.date,
      t.time,
      t.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
      t.title,
      t.merchant,
      categoryName(t.category),
      t.paymentMethod,
      accountOf(t, places.accounts)?.name ?? '',
      regionOf(t),
      t.location,
      t.lat ?? '',
      t.lng ?? '',
      t.amount,
      t.receiptSource,
      t.notes,
      t.itemsSummary,
    ]),
    ...transfers.map((t) => [
      t.date,
      t.time,
      'Transfer',
      transferKind(t),
      transferLabel(t, places),
      '', '', '', '', '', '', '',
      t.amount,
      '',
      t.notes,
      '',
    ]),
  ].sort((a, b) => `${b[0]} ${b[1]}`.localeCompare(`${a[0]} ${a[1]}`));
  return '\uFEFF' + [headers, ...rows].map((row) => row.map(sanitizeCsvCell).join(';')).join('\r\n');
}
