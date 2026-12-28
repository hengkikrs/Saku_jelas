import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRupiah,
  formatDateId,
  computeSummary,
  computeDistrictHeatmap,
  computeCalendarHeatmap,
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

test('computeDistrictHeatmap ranks highest spending district with intensity 1', () => {
  const h = computeDistrictHeatmap(sampleTransactions);
  assert.equal(h[0].district, 'Jakarta Selatan');
  assert.equal(h[0].amount, 400000);
  assert.equal(h[0].intensity, 1);
  assert.equal(h[1].district, 'Jakarta Pusat');
  assert.equal(h[1].intensity, 0.5);
});

test('computeCalendarHeatmap returns exact window length and marks active days', () => {
  const cal = computeCalendarHeatmap(sampleTransactions, 10, '2026-12-07');
  assert.equal(cal.length, 10);
  const dec5 = cal.find((d) => d.date === '2026-12-05');
  assert.equal(dec5?.amount, 400000);
  assert.equal(dec5?.count, 2);
  assert.ok((dec5?.level ?? 0) >= 3);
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
