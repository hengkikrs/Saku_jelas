import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountBalances, emptyWealth } from './accounts';
import { readCondition } from './condition';
import {
  computeBudgetOverview,
  computeCategoryBreakdown,
  computeMonthlyTrend,
  computeSummary,
  filterByPeriod,
  getMonthKey,
  listForPeriod,
  untilToday,
  wholeShares,
} from './finance-utils';
import { computeMonthCalendar, computeNetWorthAt } from './insights';
import type { BudgetItem, Category, TransactionItem, WealthData } from './types';

const TODAY = '2026-12-30';
let n = 0;
const tx = (date: string, amount: number, category: Category = 'Makanan & Minuman', extra: Partial<TransactionItem> = {}): TransactionItem => ({
  id: `t${++n}`,
  ownerId: 'u',
  title: 'Uji',
  merchant: 'Toko',
  type: category === 'Gaji & Usaha' ? 'income' : 'expense',
  amount,
  category,
  paymentMethod: 'Tunai',
  location: '',
  district: 'Lainnya',
  date,
  time: '10:00',
  notes: '',
  receiptSource: 'manual',
  itemsSummary: '',
  ...extra,
});
const wealthOf = (opening: number, more: Partial<WealthData> = {}): WealthData => ({
  ...emptyWealth(),
  accounts: [{ ...emptyWealth().accounts[0], opening }],
  ...more,
});
/** Tiga bulan dengan gaji tanggal 1 dan belanja tiap minggu yang sama besarnya */
const months = (salary: number, weekly: number) =>
  ['2026-10', '2026-11', '2026-12'].flatMap((m) => [
    ...(salary ? [tx(`${m}-01`, salary, 'Gaji & Usaha')] : []),
    ...['04', '11', '18', '25'].map((d) => tx(`${m}-${d}`, weekly)),
  ]);
const budget = (category: BudgetItem['category'], limitAmount: number): BudgetItem => ({
  id: `b-${category}`,
  ownerId: 'u',
  category,
  limitAmount,
  month: '2026-12',
});
const read = (transactions: TransactionItem[], opening = 0, budgets: BudgetItem[] = [], more: Partial<WealthData> = {}) =>
  readCondition({ transactions, budgets, wealth: wealthOf(opening, more) }, TODAY);

test('tiap keadaan punya suasana sendiri', () => {
  // Keluar melebihi masuk dan saldonya tinggal sedikit
  assert.equal(read(months(4_000_000, 1_500_000), 7_000_000).mood, 'kacau');
  assert.equal(read(months(4_000_000, 1_500_000), 0).mood, 'kacau', 'saldo minus');
  // Keluar melebihi masuk, tetapi saldonya masih panjang
  assert.equal(read(months(4_000_000, 1_500_000), 60_000_000).mood, 'waspada');
  // Hanya 5% yang tersisa
  assert.equal(read(months(4_000_000, 950_000), 10_000_000).mood, 'waspada');
  // Sisa 15% dan saldo dua bulan
  assert.equal(read(months(4_000_000, 850_000), 6_000_000).mood, 'cukup');
  // Sisa 40% dan saldo sekitar empat bulan
  assert.equal(read(months(4_000_000, 600_000), 5_000_000).mood, 'aman');
  assert.equal(read(months(4_000_000, 600_000), 40_000_000).mood, 'mantap');
  assert.equal(read([tx(TODAY, 25_000)], 500_000).mood, 'baru');
  assert.equal(read([], 500_000).mood, 'baru');
  const coffee = read([tx(TODAY, 25_000)], 500_000).signals.map((s) => s.text).join(' ');
  assert.match(coffee, /Saldo sekarang Rp 475\.000/);
  assert.doesNotMatch(coffee, /sebulan|3 bulan/, 'satu kopi tidak cukup untuk memperkirakan sebulan');
});

test('satu anggaran yang lewat menurunkan suasana, bukan membuatnya kacau', () => {
  const list = months(4_000_000, 600_000);
  const safe = read(list, 40_000_000, [budget('Makanan & Minuman', 4_000_000)]);
  assert.equal(safe.mood, 'mantap');
  assert.match(safe.signals.find((s) => s.id === 'anggaran')!.text, /masih aman \(1 kategori\)/);
  const over = read(list, 40_000_000, [budget('Makanan & Minuman', 2_000_000)]);
  assert.equal(over.mood, 'cukup');
  assert.equal(over.signals[0].id, 'anggaran', 'yang perlu perhatian tampil paling atas');
  assert.match(over.signals[0].text, /Makanan & Minuman bulan ini lewat Rp 400\.000\./);
});

test('akun minus dan utang besar terbaca walau total saldo positif', () => {
  const list = months(4_000_000, 600_000);
  const accounts = [
    { ...emptyWealth().accounts[0], opening: 40_000_000 },
    { ...emptyWealth().accounts[0], id: 'ovo', name: 'OVO', opening: -50_000 },
  ];
  const minus = read(list, 0, [], { accounts });
  assert.equal(minus.mood, 'waspada');
  assert.match(minus.signals[0].text, /Saldo OVO minus Rp 50\.000/);
  const debt = read(list, 40_000_000, [], {
    items: [{ id: 'kpr', name: 'KPR', kind: 'debt', values: [{ date: '2026-01-01', value: 300_000_000 }] }],
  });
  assert.match(debt.signals[0].text, /Utang Rp 300\.000\.000/);
});

test('belanja bulan ini dibandingkan sampai tanggal yang sama', () => {
  const list = [...months(9_000_000, 600_000), tx('2026-09-15', 100_000), tx('2026-11-01', 100_000), tx('2026-12-20', 1_300_000)];
  const month = read(list, 40_000_000).signals.find((s) => s.id === 'bulan')!;
  assert.match(month.text, /Rp 3\.700\.000, 48% lebih besar daripada bulan lalu sampai tanggal 30/);
  assert.equal(month.tone, 'warn');
});

test('angka insight sama dengan kartu tiga bulan di halaman depan', () => {
  const list = months(4_000_000, 600_000);
  const s = computeSummary(filterByPeriod(list, '3m', TODAY));
  assert.equal(s.netBalance, 4_800_000);
  assert.match(read(list, 5_000_000).signals.map((x) => x.text).join(' '), /Rp 4\.800\.000 atau 40% uang masuk/);
});

test('tiga bulan selalu memuat tiga kali gajian, di tanggal berapa pun', () => {
  for (const payday of ['01', '15', '25', '28']) {
    const pays = Array.from({ length: 30 }, (_, i) => tx(`${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-${payday}`, 1));
    for (let i = 0; i < 500; i++) {
      const day = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
      const count = filterByPeriod(pays, '3m', day).length;
      assert.equal(count, 3, `gajian tanggal ${payday}, dilihat ${day}`);
    }
  }
});

test('catatan yang tanggalnya belum tiba tidak mengubah satu pun jumlah', () => {
  const list = months(4_000_000, 600_000);
  const later = [...list, tx('2026-12-31', 900_000), tx('2026-12-31', 7_000_000, 'Gaji & Usaha'), tx('2027-02-01', 100_000)];
  const wealth = wealthOf(5_000_000);
  const budgets = [budget('Makanan & Minuman', 3_000_000)];
  for (const period of ['1d', '7d', '1m', '3m', 'all'] as const) {
    assert.deepEqual(computeSummary(filterByPeriod(later, period, TODAY)), computeSummary(filterByPeriod(list, period, TODAY)));
  }
  assert.deepEqual(readCondition({ transactions: later, budgets, wealth }, TODAY), readCondition({ transactions: list, budgets, wealth }, TODAY));
  assert.deepEqual(computeNetWorthAt(later, wealth, TODAY), computeNetWorthAt(list, wealth, TODAY));
  const calendar = computeMonthCalendar(later, '2026-12', TODAY);
  assert.equal(calendar.expense, 2_400_000);
  assert.equal(calendar.days[30].expense, 900_000, 'tetap tampil di kotak tanggalnya');
  assert.equal(listForPeriod(later, '3m', TODAY).length, later.length, 'tetap ada di daftar transaksi');
  assert.equal(listForPeriod(later, '7d', TODAY).length, filterByPeriod(list, '7d', TODAY).length);
});

test('saldo, laporan, tren, kalender, donat, dan anggaran saling cocok', () => {
  // Acak tetapi tetap: jumlah yang tidak bulat di banyak kategori, termasuk catatan bertanggal nanti
  const cats: Category[] = ['Makanan & Minuman', 'Belanja Harian', 'Transportasi', 'Lainnya', 'Hiburan', 'Kesehatan', 'Pendidikan'];
  let seed = 7;
  const next = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
  const list = Array.from({ length: 400 }, () => {
    const date = new Date(Date.UTC(2026, 6, 1 + next(200))).toISOString().slice(0, 10);
    return next(8) === 0 ? tx(date, 1_000 + next(5_000_000), 'Gaji & Usaha') : tx(date, 1 + next(400_000), cats[next(cats.length)], { accountId: next(2) ? 'bri' : 'utama' });
  });
  const wealth: WealthData = {
    accounts: [
      { ...emptyWealth().accounts[0], opening: 1_234_567 },
      { ...emptyWealth().accounts[0], id: 'bri', name: 'BRI', opening: 7_654_321 },
    ],
    transfers: [{ id: 'tf', from: 'bri', to: 'utama', amount: 333_333, date: '2026-11-11', time: '10:00', notes: '' }],
    items: [],
  };
  const past = untilToday(list, TODAY);
  assert.ok(past.length < list.length);
  const total = [...accountBalances(wealth, list, TODAY).values()].reduce((sum, v) => sum + v, 0);
  const all = computeSummary(filterByPeriod(list, 'all', TODAY));
  assert.equal(total, 1_234_567 + 7_654_321 + all.totalIncome - all.totalExpense, 'saldo = saldo awal + masuk - keluar');
  assert.equal(computeNetWorthAt(list, wealth, TODAY).net, total);

  const trend = computeMonthlyTrend(past);
  assert.equal(trend.reduce((sum, m) => sum + m.net, 0), all.netBalance);
  const calendar = computeMonthCalendar(list, getMonthKey(TODAY), TODAY);
  const last = trend.at(-1)!;
  assert.deepEqual([calendar.income, calendar.expense], [last.income, last.expense]);
  assert.equal(computeBudgetOverview([], past, getMonthKey(TODAY)).totalSpent, last.expense);

  const parts = computeCategoryBreakdown(past);
  assert.equal(parts.reduce((sum, c) => sum + c.amount, 0), all.totalExpense, 'jumlah kategori = Keluar');
  assert.equal(parts.reduce((sum, c) => sum + c.percentage, 0), 100);
});

test('persentase selalu berjumlah 100', () => {
  assert.deepEqual(wholeShares([1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(wholeShares([999, 1]), [100, 0]);
  assert.deepEqual(wholeShares([]), []);
  assert.deepEqual(wholeShares([0]), [0]);
});
