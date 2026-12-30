import { accountBalances, overdraftOf, savedAmount } from './accounts';
import { formatMonthLabel, getMonthKey, getTodayDateStr, untilToday } from './finance-utils';
import type { Category, TransactionItem, WealthData, WealthItem } from './types';

/* ---------- Kalender pemasukan dan pengeluaran ---------- */

export interface CalendarDay {
  date: string;
  day: number;
  income: number;
  expense: number;
  count: number;
}

export interface MonthCalendar {
  /** Kotak kosong sebelum tanggal 1, minggu dimulai hari Senin */
  leading: number;
  days: CalendarDay[];
  /** Jumlah sampai hari ini; tanggal yang belum tiba tampil di kotaknya tetapi tidak dijumlahkan */
  income: number;
  expense: number;
  maxIncome: number;
  maxExpense: number;
}

export function shiftMonth(monthKey: string, offset: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const index = y * 12 + (m - 1) + offset;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

export function computeMonthCalendar(
  transactions: TransactionItem[],
  monthKey: string,
  today = getTodayDateStr()
): MonthCalendar {
  const [y, m] = monthKey.split('-').map(Number);
  const total = new Date(y, m, 0).getDate();
  const days: CalendarDay[] = Array.from({ length: total }, (_, i) => ({
    date: `${monthKey}-${String(i + 1).padStart(2, '0')}`,
    day: i + 1,
    income: 0,
    expense: 0,
    count: 0,
  }));
  for (const t of transactions) {
    if (getMonthKey(t.date) !== monthKey) continue;
    const day = days[Number(t.date.slice(8, 10)) - 1];
    if (!day) continue;
    day[t.type] += t.amount;
    day.count += 1;
  }
  const past = untilToday(days, today);
  return {
    leading: (new Date(y, m - 1, 1).getDay() + 6) % 7,
    days,
    income: past.reduce((sum, d) => sum + d.income, 0),
    expense: past.reduce((sum, d) => sum + d.expense, 0),
    maxIncome: Math.max(0, ...days.map((d) => d.income)),
    maxExpense: Math.max(0, ...days.map((d) => d.expense)),
  };
}

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export interface FlowDay extends CalendarDay {
  incomeLevel: HeatLevel;
  expenseLevel: HeatLevel;
}

export interface FlowWeek {
  /** Tanggal Senin minggu itu */
  start: string;
  /** Nama bulan, hanya di minggu pertama bulan itu */
  month: string;
  /** Senin sampai Minggu; null untuk hari yang belum terjadi */
  days: (FlowDay | null)[];
}

/** Empat tingkat menurut kuartil, supaya satu nominal besar tidak memucatkan hari lain. */
function levelScale(amounts: number[]): (amount: number) => HeatLevel {
  const sorted = amounts.filter((a) => a > 0).sort((a, b) => a - b);
  const max = sorted[sorted.length - 1] ?? 0;
  const at = (q: number) => sorted[Math.floor((sorted.length - 1) * q)] ?? 0;
  return (amount) => {
    if (amount <= 0) return 0;
    if (sorted.length < 4) {
      const ratio = amount / max;
      return ratio >= 0.85 ? 4 : ratio >= 0.6 ? 3 : ratio >= 0.35 ? 2 : 1;
    }
    return amount > at(0.75) ? 4 : amount > at(0.5) ? 3 : amount > at(0.25) ? 2 : 1;
  };
}

/** Kalender mingguan: tiap kolom satu minggu dari Senin, kolom terakhir minggu ini. */
export function computeFlowWeeks(transactions: TransactionItem[], weeks = 12, today = getTodayDateStr()): FlowWeek[] {
  const byDate = new Map<string, { income: number; expense: number; count: number }>();
  for (const t of transactions) {
    const day = byDate.get(t.date) ?? { income: 0, expense: 0, count: 0 };
    day[t.type] += t.amount;
    day.count += 1;
    byDate.set(t.date, day);
  }
  const [y, m, d] = today.split('-').map(Number);
  const sinceMonday = (new Date(y, m - 1, d).getDay() + 6) % 7;
  const dateAt = (offset: number) => getTodayDateStr(new Date(y, m - 1, d - sinceMonday + offset));

  const days = Array.from({ length: weeks * 7 }, (_, i) => {
    const date = dateAt(i - (weeks - 1) * 7);
    return {
      date,
      day: Number(date.slice(8)),
      ...(byDate.get(date) ?? { income: 0, expense: 0, count: 0 }),
    };
  });
  const past = days.filter((day) => day.date <= today);
  const incomeLevel = levelScale(past.map((day) => day.income));
  const expenseLevel = levelScale(past.map((day) => day.expense));

  let lastMonth = '';
  return Array.from({ length: weeks }, (_, w) => {
    const week = days.slice(w * 7, w * 7 + 7);
    // Minggu yang membelah dua bulan ikut bulan yang harinya lebih banyak, yaitu bulan hari Kamisnya
    const month = getMonthKey(week[3].date <= today ? week[3].date : today);
    const starts = month !== lastMonth;
    lastMonth = month;
    return {
      start: week[0].date,
      month: starts ? formatMonthLabel(month) : '',
      days: week.map((day) =>
        day.date <= today
          ? { ...day, incomeLevel: incomeLevel(day.income), expenseLevel: expenseLevel(day.expense) }
          : null
      ),
    };
  });
}

/* ---------- Diagram Sankey ---------- */

export type FlowKind = 'income' | 'hub' | 'expense' | 'saved' | 'reserve';

export interface FlowNode {
  id: string;
  label: string;
  kind: FlowKind;
  category?: Category;
  value: number;
  x: number;
  y: number;
  height: number;
}

export interface FlowLink {
  id: string;
  /** id simpul di sisi luar (sumber atau tujuan), dipakai untuk warna dan sorotan */
  nodeId: string;
  value: number;
  path: string;
  thickness: number;
}

export interface MoneyFlow {
  nodes: FlowNode[];
  links: FlowLink[];
  height: number;
  total: number;
}

const NODE_WIDTH = 14;
/** Tinggi minimum tiap baris agar dua baris teks selalu muat */
const MIN_ROW = 42;

function sumByCategory(transactions: TransactionItem[]) {
  const map = new Map<Category, number>();
  for (const t of transactions) map.set(t.category, (map.get(t.category) ?? 0) + t.amount);
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

/**
 * Sumber uang -> uang tersedia -> kategori pengeluaran dan sisa. Bila pengeluaran
 * melebihi pemasukan, kekurangannya muncul sebagai sumber "Dari saldo sebelumnya",
 * jadi jumlah kiri dan kanan selalu sama.
 */
export function computeMoneyFlow(transactions: TransactionItem[], width: number, maxTargets = 8): MoneyFlow {
  const incomes = sumByCategory(transactions.filter((t) => t.type === 'income'));
  const expenses = sumByCategory(transactions.filter((t) => t.type === 'expense'));
  const income = incomes.reduce((sum, [, v]) => sum + v, 0);
  const expense = expenses.reduce((sum, [, v]) => sum + v, 0);
  const total = Math.max(income, expense);
  if (total <= 0) return { nodes: [], links: [], height: 0, total: 0 };

  type Raw = Pick<FlowNode, 'id' | 'label' | 'kind' | 'category' | 'value'>;
  const left: Raw[] = incomes.map(([category, value]) => ({
    id: `in-${category}`,
    label: category,
    kind: 'income',
    category,
    value,
  }));
  if (expense > income) {
    left.push({ id: 'reserve', label: 'Dari saldo sebelumnya', kind: 'reserve', value: expense - income });
  }

  let shown = expenses;
  if (expenses.length > maxTargets) {
    const top = expenses.filter(([c]) => c !== 'Lainnya').slice(0, maxTargets - 1);
    const rest = expense - top.reduce((sum, [, v]) => sum + v, 0);
    shown = [...top, ['Lainnya', rest]];
  }
  const right: Raw[] = shown.map(([category, value]) => ({
    id: `out-${category}`,
    label: category,
    kind: 'expense',
    category,
    value,
  }));
  if (income > expense) {
    right.unshift({ id: 'saved', label: 'Tersisa', kind: 'saved', value: income - expense });
  }

  const rows = Math.max(left.length, right.length);
  const barHeight = Math.max(200, rows * 34);
  const scale = barHeight / total;
  const columnHeight = (nodes: Raw[]) =>
    nodes.reduce((sum, n) => sum + Math.max(n.value * scale, MIN_ROW), 0) + (nodes.length - 1) * 6;
  const height = Math.ceil(Math.max(columnHeight(left), columnHeight(right), barHeight));

  const place = (nodes: Raw[], x: number): FlowNode[] => {
    let y = (height - columnHeight(nodes)) / 2;
    return nodes.map((n) => {
      const h = Math.max(2, n.value * scale);
      const slot = Math.max(n.value * scale, MIN_ROW);
      const node = { ...n, x, y: y + (slot - h) / 2, height: h };
      y += slot + 6;
      return node;
    });
  };

  const hubX = Math.round((width - NODE_WIDTH) * 0.42);
  const hub: FlowNode = {
    id: 'hub',
    label: 'Uang tersedia',
    kind: 'hub',
    value: total,
    x: hubX,
    y: (height - barHeight) / 2,
    height: barHeight,
  };
  const leftNodes = place(left, 0);
  const rightNodes = place(right, width - NODE_WIDTH);

  const ribbon = (x0: number, y0: number, x1: number, y1: number, h: number) => {
    const mid = (x0 + x1) / 2;
    return `M${x0} ${y0}C${mid} ${y0} ${mid} ${y1} ${x1} ${y1}V${y1 + h}C${mid} ${y1 + h} ${mid} ${y0 + h} ${x0} ${y0 + h}Z`;
  };
  const links: FlowLink[] = [];
  let offset = hub.y;
  for (const n of leftNodes) {
    const h = n.value * scale;
    links.push({ id: `${n.id}>hub`, nodeId: n.id, value: n.value, thickness: h, path: ribbon(NODE_WIDTH, n.y, hubX, offset, h) });
    offset += h;
  }
  offset = hub.y;
  for (const n of rightNodes) {
    const h = n.value * scale;
    links.push({ id: `hub>${n.id}`, nodeId: n.id, value: n.value, thickness: h, path: ribbon(hubX + NODE_WIDTH, offset, n.x, n.y, h) });
    offset += h;
  }
  return { nodes: [...leftNodes, hub, ...rightNodes], links, height, total };
}

export const FLOW_NODE_WIDTH = NODE_WIDTH;

/* ---------- Kekayaan bersih ---------- */

/** Nilai yang berlaku pada tanggal itu; sebelum catatan pertama dipakai nilai pertama. */
export function wealthValueAt(item: WealthItem, date: string): number {
  let value = item.values[0]?.value ?? 0;
  for (const v of item.values) if (v.date <= date) value = v.value;
  return value;
}

export interface NetWorthPoint {
  month: string;
  label: string;
  cash: number;
  /** Isi kantong tabungan yang diambil dari akun */
  savings: number;
  assets: number;
  debts: number;
  net: number;
}

export function computeNetWorthAt(
  transactions: TransactionItem[],
  wealth: WealthData,
  date: string
): Omit<NetWorthPoint, 'month' | 'label'> {
  const sum = (kind: WealthItem['kind']) =>
    wealth.items.filter((i) => i.kind === kind).reduce((s, i) => s + wealthValueAt(i, date), 0);
  const balances = accountBalances(wealth, transactions, date);
  const cash = [...balances.values()].reduce((s, v) => s + Math.max(0, v), 0);
  const assets = sum('asset');
  const debts = sum('debt') + overdraftOf(balances);
  const savings = savedAmount(untilToday(wealth.transfers, date));
  return { cash, savings, assets, debts, net: cash + savings + assets - debts };
}

/** Posisi tiap akhir bulan; bulan berjalan memakai hari ini. */
export function computeNetWorthSeries(
  transactions: TransactionItem[],
  wealth: WealthData,
  months = 6,
  today = getTodayDateStr()
): NetWorthPoint[] {
  const current = getMonthKey(today);
  return Array.from({ length: months }, (_, i) => {
    const month = shiftMonth(current, i - months + 1);
    return {
      month,
      label: formatMonthLabel(month),
      ...computeNetWorthAt(transactions, wealth, month === current ? today : `${month}-31`),
    };
  });
}

/** Mencatat nilai baru; dua perubahan di hari yang sama saling menggantikan. */
export function withNewValue(item: WealthItem, value: number, date: string): WealthItem {
  const values = [...item.values.filter((v) => v.date !== date), { date, value }].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  return { ...item, values };
}
