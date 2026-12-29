import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetsForMonth, computeBudgetOverview } from './finance-utils';
import type { BudgetItem, ExpenseCategory, TransactionItem } from './types';

const tx = (over: Partial<TransactionItem>): TransactionItem => ({
  id: 't', ownerId: 'u', title: 'x', merchant: 'y', type: 'expense', amount: 1000, category: 'Lainnya',
  paymentMethod: 'Tunai', location: '', district: 'Lainnya', date: '2026-12-10', time: '10:00', notes: '',
  receiptSource: 'manual', itemsSummary: '', ...over,
});
const budget = (category: ExpenseCategory, limitAmount: number, month: string): BudgetItem => ({
  id: `${category}-${month}`, ownerId: 'u', category, limitAmount, month,
});

test('pengeluaran di kategori tanpa batas tetap tercatat dan mengurangi sisa anggaran', () => {
  const budgets = [budget('Hiburan', 50_000, '2026-12')];
  const before = computeBudgetOverview(budgets, [tx({ category: 'Hiburan', amount: 10_000 })], '2026-12');
  const after = computeBudgetOverview(
    budgets,
    [tx({ category: 'Hiburan', amount: 10_000 }), tx({ category: 'Lainnya', amount: 15_000 })],
    '2026-12'
  );
  assert.equal(before.remaining, 40_000);
  assert.equal(after.remaining, 25_000);
  assert.equal(after.totalSpent, 25_000);
  assert.deepEqual(after.unbudgeted, [{ category: 'Lainnya', spent: 15_000 }]);
});

test('"Lainnya" sebagai pemasukan tidak memotong anggaran', () => {
  const result = computeBudgetOverview([budget('Lainnya', 50_000, '2026-12')], [tx({ type: 'income' })], '2026-12');
  assert.equal(result.remaining, 50_000);
  assert.deepEqual(result.unbudgeted, []);
});

test('batas bulan lalu tetap berlaku saat bulan berganti sampai diubah', () => {
  const budgets = [budget('Hiburan', 50_000, '2026-11'), budget('Hiburan', 70_000, '2026-12')];
  assert.deepEqual(budgetsForMonth(budgets, '2027-01').map((b) => b.limitAmount), [70_000]);
  assert.deepEqual(budgetsForMonth(budgets, '2026-11').map((b) => b.limitAmount), [50_000]);
  assert.deepEqual(budgetsForMonth(budgets, '2026-10'), []);
  assert.equal(computeBudgetOverview(budgets, [], '2027-01').remaining, 70_000);
});
