import test from 'node:test';
import assert from 'node:assert/strict';
import { MAIN_ACCOUNT, accountBalances, removeAccount, saveAccount } from './accounts';
import { emptyData, hasDemo, idsOf, isBlank, mergeData, sampleIdOf, withoutCopied, withoutDemo, type UserData } from './backup';
import { cleanTransaction, type TransactionInput } from './clean';
import { createSeedBudgets, createSeedGoals, createSeedTransactions, createSeedWealth } from './seed-data';
import { applyChanges } from './sync-data';

const TODAY = '2027-01-02';
const tx = (id: string, over: Partial<TransactionInput> = {}) =>
  cleanTransaction(id, 'u', { title: 'Makan', merchant: 'Warteg', amount: 10_000, category: 'Lainnya', date: '2026-12-20', time: '10:00', ...over });
const demo = (): UserData => ({
  transactions: createSeedTransactions(),
  budgets: createSeedBudgets(),
  goals: createSeedGoals(),
  wealth: createSeedWealth(),
});
const withCash = (opening: number, over: Partial<UserData> = {}): UserData => {
  const data = emptyData();
  return { ...data, wealth: { ...data.wealth, accounts: [{ ...data.wealth.accounts[0], opening }] }, ...over };
};
const balance = (d: UserData, id: string = MAIN_ACCOUNT) => accountBalances(d.wealth, d.transactions, TODAY).get(id);

test('data baru disebut kosong hanya bila benar-benar belum ada isinya', () => {
  const empty = emptyData();
  assert.equal(isBlank(empty), true);
  const bca = saveAccount(empty.wealth, [], TODAY, 'abca', { name: 'BCA', kind: 'bank', holder: '', number: '', balance: 5_000_000 });
  assert.equal(isBlank({ ...empty, wealth: bca }), false);
  assert.equal(isBlank(withCash(1)), false);
  assert.equal(isBlank({ ...empty, budgets: createSeedBudgets().slice(0, 1) }), false);
  assert.equal(isBlank({ ...empty, goals: createSeedGoals().slice(0, 1) }), false);
  assert.equal(isBlank({ ...empty, wealth: { ...empty.wealth, items: createSeedWealth().items } }), false);
  assert.equal(isBlank({ ...empty, transactions: [tx('t1')] }), false);
});

test('saldo awal akun utama dari perangkat lain ikut dijumlahkan, sekali saja', () => {
  const cloud = withCash(500_000, { transactions: [tx('c1', { amount: 50_000 })] });
  const device = withCash(1_000_000, { transactions: [tx('d1', { amount: 200_000 })] });
  assert.deepEqual([balance(cloud), balance(device)], [450_000, 800_000]);
  const merged = mergeData(cloud, device);
  assert.equal(balance(merged), 1_250_000);
  assert.equal(balance(mergeData(merged, device)), 1_250_000);
  // Cadangan lama dari catatan yang sama: saldo awalnya sudah ada di sini
  const later = { ...cloud, transactions: [...cloud.transactions, tx('c2')] };
  assert.equal(balance(mergeData(later, cloud)), balance(later));
  // Cadangan dibuat sebelum ada catatan apa pun
  assert.equal(balance(mergeData(cloud, withCash(500_000))), 450_000);
});

test('contoh yang sudah diubah menjadi catatan sendiri, yang belum diubah ditinggalkan', () => {
  const start = demo();
  const data: UserData = {
    ...start,
    transactions: start.transactions.map((t) => (t.id === 'seed-tx-005' ? { ...t, merchant: 'Warung Saya', amount: 12_345 } : t)),
    budgets: start.budgets.map((b) => (b.id === 'seed-b-2' ? { ...b, limitAmount: 777_000 } : b)),
    wealth: { ...start.wealth, items: start.wealth.items.map((i) => (i.id === 'wealth-motor' ? { ...i, name: 'Motor Vario' } : i)) },
  };
  const mine = withoutDemo(data);
  assert.deepEqual(mine.transactions.map((t) => [t.id, t.merchant, t.amount]), [['ubah-tx-005', 'Warung Saya', 12_345]]);
  assert.deepEqual(mine.budgets.map((b) => [b.id, b.limitAmount]), [['ubah-b-2', 777_000]]);
  assert.deepEqual(mine.wealth.items.map((i) => i.name), ['Motor Vario']);
  assert.equal(hasDemo(mine.transactions), false);
  assert.deepEqual(['ubah-tx-005', 'tx-1'].map(sampleIdOf), ['seed-tx-005', null]);
  // Id-nya tetap sama setiap kali dibaca, jadi tidak tersalin dua kali
  assert.deepEqual(withoutDemo(data), mine);
});

test('saldo akun contoh yang dibetulkan pengguna tidak bergeser saat contohnya ditinggalkan', () => {
  const start = demo();
  const wealth = saveAccount(start.wealth, start.transactions, TODAY, 'contoh-bri', {
    name: 'BRI Saya', kind: 'bank', holder: 'Saya', number: '', balance: 3_000_000,
  });
  const data = { ...start, wealth, transactions: [...start.transactions, tx('t1', { amount: 100_000, accountId: 'contoh-bri', date: TODAY })] };
  assert.equal(balance(data, 'contoh-bri'), 2_900_000);
  const mine = withoutDemo(data);
  assert.equal(balance(mine, 'contoh-bri'), 2_900_000);
  assert.deepEqual(mine.wealth.accounts.map((a) => a.id), [MAIN_ACCOUNT, 'contoh-bri']);
  assert.equal(balance(mine), 0);
  // Saldo Cash yang diketik sendiri juga bertahan
  const cash = saveAccount(start.wealth, start.transactions, TODAY, MAIN_ACCOUNT, { name: 'Cash', kind: 'cash', holder: '', number: '', balance: 250_000 });
  assert.equal(balance(withoutDemo({ ...start, wealth: cash })), 250_000);
});

test('akun contoh yang dihapus tidak meninggalkan uang contoh di Cash', () => {
  const start = demo();
  for (const ids of [['contoh-ovo'], ['contoh-bri'], ['contoh-ovo', 'contoh-bri']]) {
    const wealth = ids.reduce(removeAccount, start.wealth);
    assert.deepEqual(withoutDemo({ ...start, wealth }).wealth.accounts.map((a) => [a.id, a.opening]), [[MAIN_ACCOUNT, 0]]);
  }
});

test('tanpa data contoh, tidak ada yang berubah walau saldo awalnya sama dengan saldo contoh', () => {
  const data = withCash(1_000_000, { transactions: [tx('t1')] });
  assert.deepEqual(withoutDemo(data), data);
});

test('yang sudah pernah disalin lalu dihapus tidak ikut disalin lagi', () => {
  const cloud = withCash(0, { transactions: [tx('c1', { type: 'income', amount: 70_000 })] });
  const device = withCash(1_000_000, { transactions: [tx('d1', { amount: 200_000 })] });
  const copied = new Set(idsOf(device));
  const after = applyChanges(mergeData(cloud, device), [{ do: 'dropTransaction', id: 'd1' }]);
  const again = withoutCopied({ ...device, transactions: [...device.transactions, tx('d2', { amount: 30_000 })] }, copied);
  assert.deepEqual(again.transactions.map((t) => t.id), ['d2']);
  const next = mergeData(after, again);
  assert.deepEqual(next.transactions.map((t) => t.id), ['c1', 'd2']);
  assert.equal(balance(next), balance(after)! - 30_000);
  assert.equal(withoutCopied(device, new Set()), device);
});
