import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRupiah,
  formatDateId,
  computeSummary,
  computeRegionHeatmap,
  computeCategoryRegionMatrix,
  computeMerchantStats,
  filterByPeriod,
  listForPeriod,
  periodRange,
  periodText,
  computeTimeHeatmap,
  computeBudgetStatuses,
  normalizeDistrict,
  buildTransactionsCsv,
} from './finance-utils';
import type { BudgetItem, TransactionItem } from './types';

const sampleTransactions: TransactionItem[] = [
  {
    id: 't1',
    ownerId: 'u1',
    title: 'Gaji',
    merchant: 'Kantor',
    type: 'income',
    amount: 10000000,
    category: 'Gaji & Usaha',
    paymentMethod: 'Transfer Bank',
    location: 'Sudirman',
    district: 'Jakarta Pusat',
    date: '2026-12-01',
    time: '09:00',
    notes: '',
    receiptSource: 'manual',
    itemsSummary: '',
  },
  {
    id: 't2',
    ownerId: 'u1',
    title: 'Kopi Susu',
    merchant: 'Kopi Kemang',
    type: 'expense',
    amount: 100000,
    category: 'Makanan & Minuman',
    paymentMethod: 'QRIS',
    location: 'Kemang',
    district: 'Jakarta Selatan',
    date: '2026-12-05',
    time: '14:15',
    notes: '',
    receiptSource: 'ocr',
    itemsSummary: '2x Kopi',
  },
  {
    id: 't3',
    ownerId: 'u1',
    title: 'Makan Malam',
    merchant: 'Sate Senopati',
    type: 'expense',
    amount: 300000,
    category: 'Makanan & Minuman',
    paymentMethod: 'Kartu Kredit',
    location: 'Senopati',
    district: 'Jakarta Selatan',
    date: '2026-12-05',
    time: '19:30',
    notes: '',
    receiptSource: 'manual',
    itemsSummary: '',
  },
  {
    id: 't4',
    ownerId: 'u1',
    title: 'Belanja Dapur',
    merchant: 'Pasar Menteng',
    type: 'expense',
    amount: 200000,
    category: 'Belanja Harian',
    paymentMethod: 'Kartu Debit',
    location: 'Menteng',
    district: 'Jakarta Pusat',
    date: '2026-12-06',
    time: '10:00',
    notes: '',
    receiptSource: 'manual',
    itemsSummary: '',
  },
];

test('formatRupiah formats positive, negative, and compact values cleanly', () => {
  assert.equal(formatRupiah(150000), 'Rp 150.000');
  assert.equal(formatRupiah(-50000), '-Rp 50.000');
  assert.equal(formatRupiah(2500000, true), 'Rp 2,5jt');
  assert.equal(formatRupiah(75000, true), 'Rp 75rb');
  // Dibulatkan dulu, baru dipilih satuannya
  assert.deepEqual(
    [999_499, 999_500, 999_949_999, 999_950_000, -999_500].map((n) => formatRupiah(n, true)),
    ['Rp 999rb', 'Rp 1,0jt', 'Rp 999,9jt', 'Rp 1,0M', '-Rp 1,0jt']
  );
});

test('formatDateId formats Indonesian dates accurately', () => {
  assert.equal(formatDateId('2026-12-20', 'short'), '20 Des 2026');
  assert.equal(formatDateId('2026-08-17', 'long'), '17 Agustus 2026');
});

test('computeSummary calculates income, expense, balance, and top hotspots', () => {
  const s = computeSummary(sampleTransactions);
  assert.equal(s.totalIncome, 10000000);
  assert.equal(s.totalExpense, 600000);
  assert.equal(s.netBalance, 9400000);
  assert.equal(s.savingsRate, 94);
  assert.equal(s.expenseCount, 3);
  assert.equal(s.topCategory?.category, 'Makanan & Minuman');
  assert.equal(s.topDistrict?.district, 'Jakarta Selatan');
  assert.equal(s.topMerchant?.merchant, 'Sate Senopati');
});

test('computeRegionHeatmap hanya memuat wilayah yang ada di catatan', () => {
  const h = computeRegionHeatmap(sampleTransactions);
  assert.deepEqual(h.map((r) => [r.region, r.amount, r.intensity]), [
    ['Jakarta Selatan', 400000, 1],
    ['Jakarta Pusat', 200000, 0.5],
  ]);
  assert.deepEqual(computeRegionHeatmap(sampleTransactions, 'income').map((r) => r.region), ['Jakarta Pusat']);
});

test('matriks memisahkan skala uang masuk dan keluar', () => {
  const { regions, rows } = computeCategoryRegionMatrix(sampleTransactions);
  assert.deepEqual([...regions].sort(), ['Jakarta Pusat', 'Jakarta Selatan']);
  assert.deepEqual(rows.map((r) => [r.type, r.category, r.total]), [
    ['income', 'Gaji & Usaha', 10000000],
    ['expense', 'Makanan & Minuman', 400000],
    ['expense', 'Belanja Harian', 200000],
  ]);
  assert.equal(Math.max(...rows[1].cells.map((c) => c.intensity)), 1);
  assert.deepEqual(computeMerchantStats(sampleTransactions, 'income').map((m) => m.merchant), ['Kantor']);
});

test('filter 1 hari hanya hari ini, 7 hari termasuk hari ini, semua periode berakhir hari ini', () => {
  const at = (date: string) => ({ ...sampleTransactions[1], id: date, date });
  const list = ['2026-12-08', '2026-12-07', '2026-12-06', '2026-12-01', '2026-11-30', '2026-11-08', '2026-11-07', '2026-09-08'].map(at);
  const dates = (period: Parameters<typeof filterByPeriod>[1]) => filterByPeriod(list, period, '2026-12-07').map((t) => t.date);
  assert.deepEqual(dates('1d'), ['2026-12-07']);
  assert.deepEqual(dates('7d'), ['2026-12-07', '2026-12-06', '2026-12-01']);
  assert.equal(dates('1m').at(-1), '2026-11-08');
  assert.equal(dates('3m').at(-1), '2026-09-08');
  assert.equal(dates('all').length, 7, 'besok belum dihitung, sama seperti saldo akun');
});

test('tanggal pilihan sendiri memuat kedua ujungnya, dan yang belum tiba hanya masuk daftar', () => {
  const list = ['2026-12-20', '2026-12-08', '2026-12-07', '2026-12-01', '2026-11-30', '2026-11-28', '2026-11-27'].map((date) => ({ date }));
  const today = '2026-12-07';
  const dates = (rows: { date: string }[]) => rows.map((t) => t.date);
  const range = { from: '2026-11-28', to: '2026-12-08' };
  assert.deepEqual(dates(filterByPeriod(list, range, today)), ['2026-12-07', '2026-12-01', '2026-11-30', '2026-11-28']);
  assert.deepEqual(dates(listForPeriod(list, range, today)), ['2026-12-08', '2026-12-07', '2026-12-01', '2026-11-30', '2026-11-28']);
  const past = { from: '2026-11-01', to: '2026-11-30' };
  assert.deepEqual(dates(filterByPeriod(list, past, today)), ['2026-11-30', '2026-11-28', '2026-11-27']);
  assert.deepEqual(listForPeriod(list, past, today), filterByPeriod(list, past, today), 'catatan nanti di luar rentang tidak ikut');
  assert.deepEqual(filterByPeriod(list, { from: '2026-12-02', to: '2026-12-06' }, today), []);
  // Rentang yang sama dengan pilihan cepat memberi isi yang sama
  for (const period of ['1d', '7d', '1m', '3m'] as const) {
    assert.deepEqual(filterByPeriod(list, periodRange(period, today), today), filterByPeriod(list, period, today));
  }
});

test('nama rentang tanggal ringkas dan tidak mengulang bulan atau tahun yang sama', () => {
  const text = (from: string, to: string) => periodText({ from, to });
  assert.equal(text('2026-12-15', '2026-12-15'), '15 Des 2026');
  assert.equal(text('2026-12-01', '2026-12-15'), '1–15 Des 2026');
  assert.equal(text('2026-11-28', '2026-12-05'), '28 Nov – 5 Des 2026');
  assert.equal(text('2025-12-28', '2026-01-05'), '28 Des 2025 – 5 Jan 2026');
  assert.equal(periodText('7d'), '7 hari terakhir');
});

test('computeTimeHeatmap buckets expenses into correct day/hour blocks', () => {
  const cells = computeTimeHeatmap(sampleTransactions);
  assert.equal(cells.length, 49);
  // 2026-12-05 is Saturday -> dayIndex 5
  const satEvening = cells.find((c) => c.dayIndex === 5 && c.blockIndex === 5); // 18-21
  assert.equal(satEvening?.amount, 300000);
  assert.equal(satEvening?.intensity, 1);
});

test('computeBudgetStatuses flags safe, warning, and exceeded states', () => {
  const budgets: BudgetItem[] = [
    { id: 'b1', ownerId: 'u1', category: 'Makanan & Minuman', limitAmount: 350000, month: '2026-12' },
    { id: 'b2', ownerId: 'u1', category: 'Belanja Harian', limitAmount: 240000, month: '2026-12' },
    { id: 'b3', ownerId: 'u1', category: 'Transportasi', limitAmount: 500000, month: '2026-12' },
  ];
  const statuses = computeBudgetStatuses(budgets, sampleTransactions, '2026-12');
  const food = statuses.find((s) => s.budget.category === 'Makanan & Minuman');
  const shop = statuses.find((s) => s.budget.category === 'Belanja Harian');
  const trans = statuses.find((s) => s.budget.category === 'Transportasi');
  assert.equal(food?.status, 'exceeded');
  assert.equal(shop?.status, 'warning');
  assert.equal(trans?.status, 'safe');
});

test('normalizeDistrict detects Indonesian neighborhoods cleanly', () => {
  assert.equal(normalizeDistrict('Jl. Kemang Raya No. 42, Jakarta Selatan'), 'Jakarta Selatan');
  assert.equal(normalizeDistrict('Jl. Sabang No. 18, Menteng'), 'Jakarta Pusat');
  assert.equal(normalizeDistrict('Tokopedia Marketplace'), 'Online & Digital');
  assert.equal(normalizeDistrict('Jl. Braga Bandung'), 'Bandung');
});

test('buildTransactionsCsv escapes formula injection characters', () => {
  const csv = buildTransactionsCsv([
    { ...sampleTransactions[0], title: '=SUM(A1:A2)', merchant: 'Toko "Aman"' },
  ]);
  assert.ok(csv.includes('"\'=SUM(A1:A2)"'));
  assert.ok(csv.includes('"Toko ""Aman"""'));
});

test('buildTransactionsCsv writes coordinates as plain numbers', () => {
  const [head, row] = buildTransactionsCsv([{ ...sampleTransactions[0], lat: -6.91457, lng: 107.609 }])
    .split('\n')
    .map((line) => line.split('";"'));
  assert.equal(row[head.indexOf('Latitude')], '-6.91457');
  assert.equal(row[head.indexOf('Longitude')], '107.609');
});

test('berkas CSV terbuka rapi di Excel berbahasa Indonesia', () => {
  const csv = buildTransactionsCsv([{ ...sampleTransactions[0], location: 'Halim \u2013 Padalarang, Bandung' }]);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const [head, row] = csv.slice(1).split('\r\n');
  assert.equal(head.split(';').length, row.split(';').length);
  assert.ok(row.includes('"Halim \u2013 Padalarang, Bandung"'));
});
