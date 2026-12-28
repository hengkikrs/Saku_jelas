import {
  DISTRICTS,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type BudgetItem,
  type Category,
  type District,
  type ExpenseCategory,
  type PaymentMethod,
  type PeriodFilter,
  type TransactionItem,
} from './types';

export function formatRupiah(amount: number, compact = false): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safeAmount);
  const sign = safeAmount < 0 ? '-' : '';

  if (compact) {
    if (abs >= 1_000_000_000) {
      return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace('.', ',')}M`;
    }
    if (abs >= 1_000_000) {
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

export function getTodayDateStr(refDate = new Date()): string {
  const y = refDate.getFullYear();
  const m = String(refDate.getMonth() + 1).padStart(2, '0');
  const d = String(refDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function filterByPeriod(
  transactions: TransactionItem[],
  period: PeriodFilter,
  referenceDateStr?: string
): TransactionItem[] {
  if (period === 'all') return transactions;

  const ref = referenceDateStr
    ? new Date(`${referenceDateStr}T23:59:59`)
    : new Date();

  const days = period === '1m' ? 30 : 90;
  const start = new Date(ref.getTime() - days * 24 * 60 * 60 * 1000);
  const startStr = getTodayDateStr(start);

  return transactions.filter((t) => t.date >= startStr);
}

export interface FinancialSummary {
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  savingsRate: number; // 0..100 (or negative if overspent)
  transactionCount: number;
  expenseCount: number;
  avgDailyExpense: number;
  topCategory: { category: Category; amount: number } | null;
  topDistrict: { district: District; amount: number; count: number } | null;
  topMerchant: { merchant: string; amount: number; count: number } | null;
}

export function computeSummary(transactions: TransactionItem[]): FinancialSummary {
  let totalIncome = 0;
  let totalExpense = 0;
  let expenseCount = 0;

  const byCat = new Map<Category, number>();
  const byDistrict = new Map<District, { amount: number; count: number }>();
  const byMerchant = new Map<string, { amount: number; count: number }>();
  const activeDates = new Set<string>();

  for (const t of transactions) {
    activeDates.add(t.date);
    if (t.type === 'income') {
      totalIncome += t.amount;
    } else {
      totalExpense += t.amount;
      expenseCount += 1;
      byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
      const prevD = byDistrict.get(t.district) ?? { amount: 0, count: 0 };
      byDistrict.set(t.district, {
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
  const daySpan = Math.max(1, activeDates.size);
  const avgDailyExpense = Math.round(totalExpense / daySpan);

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
    avgDailyExpense,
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
  const total = expenses.reduce((sum, t) => sum + t.amount, 0);
  const map = new Map<Category, { amount: number; count: number }>();

  for (const t of expenses) {
    const prev = map.get(t.category) ?? { amount: 0, count: 0 };
    map.set(t.category, { amount: prev.amount + t.amount, count: prev.count + 1 });
  }

  return Array.from(map.entries())
    .map(([category, v]) => ({
      category,
      amount: v.amount,
      count: v.count,
      percentage: total > 0 ? Math.round((v.amount / total) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export interface DistrictHeatmapItem {
  district: District;
  amount: number;
  count: number;
  intensity: number; // 0..1
  topMerchant: string;
}

export function computeDistrictHeatmap(
  transactions: TransactionItem[]
): DistrictHeatmapItem[] {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const stats = new Map<
    District,
    { amount: number; count: number; merchants: Map<string, number> }
  >();

  for (const d of DISTRICTS) {
    stats.set(d, { amount: 0, count: 0, merchants: new Map() });
  }

  for (const t of expenses) {
    const bucket = stats.get(t.district) ?? {
      amount: 0,
      count: 0,
      merchants: new Map<string, number>(),
    };
    bucket.amount += t.amount;
    bucket.count += 1;
    bucket.merchants.set(t.merchant, (bucket.merchants.get(t.merchant) ?? 0) + t.amount);
    stats.set(t.district, bucket);
  }

  let maxAmount = 0;
  for (const s of stats.values()) {
    if (s.amount > maxAmount) maxAmount = s.amount;
  }

  return DISTRICTS.map((district) => {
    const s = stats.get(district)!;
    let topMerchant = '-';
    let topMerchantVal = 0;
    for (const [m, val] of s.merchants.entries()) {
      if (val > topMerchantVal) {
        topMerchantVal = val;
        topMerchant = m;
      }
    }
    return {
      district,
      amount: s.amount,
      count: s.count,
      intensity: maxAmount > 0 ? s.amount / maxAmount : 0,
      topMerchant,
    };
  }).sort((a, b) => b.amount - a.amount);
}

export interface CalendarHeatmapDay {
  date: string;
  amount: number;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export function computeCalendarHeatmap(
  transactions: TransactionItem[],
  days = 84,
  endDateStr?: string
): CalendarHeatmapDay[] {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const byDate = new Map<string, { amount: number; count: number }>();

  for (const t of expenses) {
    const prev = byDate.get(t.date) ?? { amount: 0, count: 0 };
    byDate.set(t.date, { amount: prev.amount + t.amount, count: prev.count + 1 });
  }

  const end = endDateStr ? new Date(`${endDateStr}T12:00:00`) : new Date();
  const list: { date: string; amount: number; count: number }[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 24 * 60 * 60 * 1000);
    const key = getTodayDateStr(d);
    const val = byDate.get(key) ?? { amount: 0, count: 0 };
    list.push({ date: key, amount: val.amount, count: val.count });
  }

  const nonZero = list.map((x) => x.amount).filter((x) => x > 0).sort((a, b) => a - b);
  const maxAmount = nonZero[nonZero.length - 1] ?? 0;
  const q1 = nonZero[Math.floor((nonZero.length - 1) * 0.25)] ?? 0;
  const q2 = nonZero[Math.floor((nonZero.length - 1) * 0.5)] ?? 0;
  const q3 = nonZero[Math.floor((nonZero.length - 1) * 0.75)] ?? 0;

  return list.map((item) => {
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (item.amount > 0 && maxAmount > 0) {
      if (nonZero.length < 4) {
        const ratio = item.amount / maxAmount;
        if (ratio >= 0.85) level = 4;
        else if (ratio >= 0.6) level = 3;
        else if (ratio >= 0.35) level = 2;
        else level = 1;
      } else if (item.amount > q3) {
        level = 4;
      } else if (item.amount > q2) {
        level = 3;
      } else if (item.amount > q1) {
        level = 2;
      } else {
        level = 1;
      }
    }
    return { ...item, level };
  });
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

export function computeTimeHeatmap(transactions: TransactionItem[]): TimeHeatmapCell[] {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const grid: { amount: number; count: number }[][] = Array.from({ length: 7 }, () =>
    Array.from({ length: HOUR_BLOCKS.length }, () => ({ amount: 0, count: 0 }))
  );

  for (const t of expenses) {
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
  category: ExpenseCategory;
  cells: {
    district: District;
    amount: number;
    count: number;
    intensity: number;
  }[];
  total: number;
}

export function computeCategoryDistrictMatrix(
  transactions: TransactionItem[],
  topDistrictsCount = 6
): { districts: District[]; rows: MatrixHeatmapRow[] } {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const distStats = computeDistrictHeatmap(expenses);
  const districts = distStats
    .filter((d) => d.amount > 0)
    .slice(0, topDistrictsCount)
    .map((d) => d.district);

  const activeDistricts =
    districts.length > 0 ? districts : (['Jakarta Selatan', 'Jakarta Pusat', 'Online & Digital'] as District[]);

  let maxCell = 0;
  const lookup = new Map<string, { amount: number; count: number }>();

  for (const t of expenses) {
    if (!activeDistricts.includes(t.district)) continue;
    const key = `${t.category}__${t.district}`;
    const prev = lookup.get(key) ?? { amount: 0, count: 0 };
    const next = { amount: prev.amount + t.amount, count: prev.count + 1 };
    lookup.set(key, next);
    if (next.amount > maxCell) maxCell = next.amount;
  }

  const rows: MatrixHeatmapRow[] = EXPENSE_CATEGORIES.map((category) => {
    let total = 0;
    const cells = activeDistricts.map((district) => {
      const val = lookup.get(`${category}__${district}`) ?? { amount: 0, count: 0 };
      total += val.amount;
      return {
        district,
        amount: val.amount,
        count: val.count,
        intensity: maxCell > 0 ? val.amount / maxCell : 0,
      };
    });
    return { category, cells, total };
  })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);

  return { districts: activeDistricts, rows };
}

export interface MerchantStatsItem {
  merchant: string;
  amount: number;
  count: number;
  district: District;
  category: Category;
  lastDate: string;
  intensity: number;
}

export function computeMerchantStats(
  transactions: TransactionItem[],
  limit = 10
): MerchantStatsItem[] {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const map = new Map<
    string,
    { amount: number; count: number; district: District; category: Category; lastDate: string }
  >();

  for (const t of expenses) {
    const prev = map.get(t.merchant);
    if (!prev) {
      map.set(t.merchant, {
        amount: t.amount,
        count: 1,
        district: t.district,
        category: t.category,
        lastDate: t.date,
      });
    } else {
      map.set(t.merchant, {
        amount: prev.amount + t.amount,
        count: prev.count + 1,
        district: t.date >= prev.lastDate ? t.district : prev.district,
        category: t.category,
        lastDate: t.date >= prev.lastDate ? t.date : prev.lastDate,
      });
    }
  }

  const sorted = Array.from(map.entries())
    .map(([merchant, v]) => ({ merchant, ...v }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, limit);

  const maxAmount = sorted[0]?.amount ?? 0;
  return sorted.map((s) => ({
    ...s,
    intensity: maxAmount > 0 ? s.amount / maxAmount : 0,
  }));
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
  const total = expenses.reduce((sum, t) => sum + t.amount, 0);
  const map = new Map<PaymentMethod, { amount: number; count: number }>();

  for (const m of PAYMENT_METHODS) {
    map.set(m, { amount: 0, count: 0 });
  }
  for (const t of expenses) {
    const prev = map.get(t.paymentMethod) ?? { amount: 0, count: 0 };
    map.set(t.paymentMethod, { amount: prev.amount + t.amount, count: prev.count + 1 });
  }

  return Array.from(map.entries())
    .map(([method, v]) => ({
      method,
      amount: v.amount,
      count: v.count,
      percentage: total > 0 ? Math.round((v.amount / total) * 100) : 0,
    }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.amount - a.amount);
}

export interface BudgetStatus {
  budget: BudgetItem;
  spent: number;
  remaining: number;
  percentage: number;
  status: 'safe' | 'warning' | 'exceeded';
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

  return budgets
    .filter((b) => b.month === monthKey || !b.month)
    .map((budget) => {
      const spent = spentByCategory.get(budget.category) ?? 0;
      const remaining = budget.limitAmount - spent;
      const percentage =
        budget.limitAmount > 0 ? Math.round((spent / budget.limitAmount) * 100) : 0;
      const status: BudgetStatus['status'] =
        percentage >= 100 ? 'exceeded' : percentage >= 80 ? 'warning' : 'safe';
      return { budget, spent, remaining, percentage, status };
    })
    .sort((a, b) => b.percentage - a.percentage);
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
  const str = String(value ?? '');
  const escaped = str.replace(/"/g, '""');
  const trimmed = /^[=+\-@\t\r]/.test(escaped) ? `'${escaped}` : escaped;
  return `"${trimmed}"`;
}

export function buildTransactionsCsv(transactions: TransactionItem[]): string {
  const headers = [
    'Tanggal',
    'Jam',
    'Tipe',
    'Judul',
    'Merchant',
    'Kategori',
    'Metode Pembayaran',
    'Wilayah',
    'Lokasi',
    'Nominal (IDR)',
    'Sumber',
    'Catatan',
    'Rincian Item',
  ];
  const rows = transactions.map((t) => [
    sanitizeCsvCell(t.date),
    sanitizeCsvCell(t.time),
    sanitizeCsvCell(t.type === 'income' ? 'Pemasukan' : 'Pengeluaran'),
    sanitizeCsvCell(t.title),
    sanitizeCsvCell(t.merchant),
    sanitizeCsvCell(t.category),
    sanitizeCsvCell(t.paymentMethod),
    sanitizeCsvCell(t.district),
    sanitizeCsvCell(t.location),
    sanitizeCsvCell(t.amount),
    sanitizeCsvCell(t.receiptSource),
    sanitizeCsvCell(t.notes),
    sanitizeCsvCell(t.itemsSummary),
  ]);
  return [headers.map(sanitizeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
}
