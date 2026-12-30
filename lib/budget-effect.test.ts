import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetEffect } from './budget-effect';
import { categoryBook } from './categories';
import type { BudgetItem, TransactionItem } from './types';

const today = '2026-12-30';
const budgets = [
  { id: 'b1', ownerId: 'u', category: 'Belanja Harian', limitAmount: 1_000_000, month: '2026-11' },
] as BudgetItem[];
const spent = (category: string, amount: number, date: string) => ({ type: 'expense', category, amount, date }) as TransactionItem;
const transactions = [
  spent('Belanja Harian', 300_000, '2026-12-05'),
  spent('Belanja Harian', 900_000, '2026-11-20'),
  spent('Makanan & Minuman', 500_000, '2026-12-06'),
];
const effect = (category: string, amount: number, date = today, list = transactions) =>
  budgetEffect({ budgets, transactions: list, book: categoryBook(), today }, { category: category as 'Lainnya', amount, date });

test('struk bulan ini menyebut sisa sebelum dan sesudahnya', () => {
  const e = effect('Belanja Harian', 164_500);
  assert.equal(e.before, 'Mengurangi anggaran Belanja Harian bulan ini, dari sisa Rp 700.000 menjadi Rp 535.500.');
  assert.equal(e.after, 'Sisa anggaran Belanja Harian bulan ini Rp 535.500.');
  assert.equal(e.elsewhere, false);
});

test('yang melewati batas', () => {
  const e = effect('Belanja Harian', 750_000);
  assert.equal(e.before, 'Anggaran Belanja Harian bulan ini tinggal Rp 700.000, jadi belanja ini melewatinya Rp 50.000.');
  assert.equal(e.after, 'Anggaran Belanja Harian bulan ini sudah lewat Rp 50.000.');
  const more = effect('Belanja Harian', 1_000, today, [...transactions, spent('Belanja Harian', 800_000, today)]);
  assert.equal(more.before, 'Anggaran Belanja Harian bulan ini sudah lewat Rp 100.000, dan dengan belanja ini menjadi Rp 101.000.');
});

test('struk bulan lain tidak mengurangi anggaran bulan ini', () => {
  const e = effect('Belanja Harian', 50_000, '2026-11-28');
  assert.equal(
    e.before,
    'Tanggal struknya 28 November 2026, jadi dihitung di November 2026 dan anggaran bulan ini tidak berkurang. Ubah tanggalnya bila ingin dihitung bulan ini.'
  );
  assert.equal(e.after, 'Dihitung di November 2026, jadi anggaran bulan ini tidak berkurang.');
  assert.equal(e.elsewhere, true);
});

test('tanpa batas anggaran dan tanggal yang belum tiba', () => {
  const none = effect('Kesehatan', 50_000);
  assert.equal(none.before, 'Kesehatan belum punya batas anggaran, jadi hanya tercatat sebagai pengeluaran.');
  assert.equal(none.after, 'Kesehatan belum punya batas anggaran.');
  const soon = effect('Belanja Harian', 50_000, '2026-12-31');
  assert.equal(soon.before, 'Tanggalnya belum tiba, jadi anggaran Belanja Harian baru berkurang pada 31 Desember 2026.');
  assert.equal(soon.elsewhere, true);
});
