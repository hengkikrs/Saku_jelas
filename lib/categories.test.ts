import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyWealth, readWealth } from './accounts';
import { mergeData, readBackup, withoutDemo, writeBackup, type UserData } from './backup';
import {
  activeBudgets,
  budgetCategory,
  categoryBook,
  categoryNameError,
  cloudCategory,
  newCategoryId,
  nextColor,
  ownBudgetId,
  readCategories,
  removeCategory,
  restoreCategory,
  saveCategory,
  withCurrentCategory,
  withCurrentNames,
} from './categories';
import { cleanTransaction } from './clean';
import { readCondition } from './condition';
import { buildTransactionsCsv, computeBudgetOverview, computeCategoryRegionMatrix } from './finance-utils';
import { decodeLocation, encodeLocation } from './geo';
import { collectFacts } from './money-facts';
import { EXPENSE_CATEGORIES, type BudgetItem, type Category, type CategoryItem, type TransactionItem } from './types';

const KOPI: Category = 'kabc123';
const PAW: Category = 'kpaw000';
const tx = (over: Partial<TransactionItem>): TransactionItem =>
  cleanTransaction(over.id ?? 't1', 'u', { title: 'x', merchant: 'y', amount: 1000, date: '2026-12-10', ...over });
const budget = (category: Category, limitAmount = 50_000, month = '2026-12'): BudgetItem => ({
  id: ownBudgetId(category, month) ?? `b-${month}-${limitAmount}`, ownerId: 'u', category, limitAmount, month,
});
const kopi = saveCategory([], KOPI, { name: 'Kopi', icon: 'kafe' });
const data = (over: Partial<UserData>, categories?: CategoryItem[]): UserData => ({
  transactions: [], budgets: [], goals: [], ...over, wealth: { ...emptyWealth(), ...(categories ? { categories } : {}) },
});

test('tanpa perubahan, daftarnya sama dengan bawaan', () => {
  const book = categoryBook();
  assert.deepEqual(book.expense, [...EXPENSE_CATEGORIES]);
  assert.equal(book.name('Hiburan'), 'Hiburan');
  assert.equal(book.style('Hiburan').icon, 'hiburan');
  assert.deepEqual(book.all.slice(-3), ['Gaji & Usaha', 'Investasi & Bonus', 'Lainnya']);
  assert.equal(new Set(book.all).size, book.all.length);
});

test('kategori baru muncul sebelum Lainnya dengan warna yang belum dipakai', () => {
  const two = saveCategory(kopi, PAW, { name: ' Kucing ', icon: 'paw' });
  const book = categoryBook(two);
  assert.deepEqual(book.expense.slice(-3), [KOPI, PAW, 'Lainnya']);
  assert.equal(book.name(PAW), 'Kucing');
  assert.notEqual(book.style(KOPI).color, book.style(PAW).color);
  assert.ok(!two.some((c) => c.color === nextColor(two)));
  assert.match(newCategoryId(two), /^k[a-z0-9]{6}$/);
});

test('mengganti nama tidak mengubah id, jadi catatan lama ikut bernama baru', () => {
  const items = saveCategory(kopi, 'Hiburan', { name: 'Jajan & Main', icon: 'donat' });
  const book = categoryBook(items);
  assert.equal(book.name('Hiburan'), 'Jajan & Main');
  assert.equal(book.style('Hiburan').icon, 'donat');
  assert.equal(book.style('Hiburan').color, categoryBook().style('Hiburan').color);
  assert.deepEqual(book.expense.filter((c) => c !== KOPI), [...EXPENSE_CATEGORIES]);
  assert.equal(categoryBook(saveCategory(items, KOPI, { name: 'Ngopi', icon: 'kafe' })).name(KOPI), 'Ngopi');
  assert.equal(withCurrentNames('Kurangi Hiburan minggu ini, hiburan boleh.', book), 'Kurangi Jajan & Main minggu ini, hiburan boleh.');
});

test('nama kosong, nama kembar, dan jumlah berlebihan ditolak', () => {
  assert.match(categoryNameError(kopi, '  ', PAW)!, /isi nama/);
  assert.match(categoryNameError(kopi, 'kopi ', PAW)!, /Kopi sudah ada/);
  assert.match(categoryNameError(kopi, 'gaji & usaha', PAW)!, /sudah ada/);
  assert.equal(categoryNameError(kopi, 'KOPI', KOPI), null);
  assert.match(categoryNameError(kopi, 'lainnya', KOPI)!, /Lainnya sudah ada/);
  let many: CategoryItem[] = [];
  for (let i = 0; i < 31; i++) many = saveCategory(many, `kid${String(i).padStart(3, '0')}`, { name: `K${i}`, icon: 'lain' });
  assert.match(categoryNameError(many, 'Satu lagi', PAW)!, /Paling banyak 40/);
  assert.equal(categoryNameError(many, 'Ganti nama', 'kid003'), null);
  // Setelah dihapus, namanya boleh dipakai lagi
  assert.equal(categoryNameError(removeCategory(kopi, KOPI, 'Lainnya'), 'Kopi', PAW), null);
});

test('catatan kategori yang dihapus pindah, juga bila tempat pindahnya ikut dihapus', () => {
  const list = [tx({ id: 'a', category: 'Hiburan' }), tx({ id: 'b', category: KOPI }), tx({ id: 'c', category: 'Transportasi' })];
  let items = removeCategory(kopi, 'Hiburan', KOPI);
  assert.deepEqual(withCurrentCategory(list, categoryBook(items)).map((t) => t.category), [KOPI, KOPI, 'Transportasi']);
  assert.ok(!categoryBook(items).expense.includes('Hiburan'));
  items = removeCategory(items, KOPI, 'Transportasi');
  assert.deepEqual(withCurrentCategory(list, categoryBook(items)).map((t) => t.category), ['Transportasi', 'Transportasi', 'Transportasi']);
  assert.equal(categoryBook(items).name('Hiburan'), 'Transportasi');
  assert.deepEqual(categoryBook(items).removed.map((c) => c.id), ['Hiburan']);

  const back = categoryBook(restoreCategory(items, 'Hiburan'));
  assert.equal(back.resolve('Hiburan'), 'Hiburan');
  assert.equal(back.resolve(KOPI), 'Transportasi');
  assert.deepEqual(back.removed, []);
  assert.equal(withCurrentCategory(list, categoryBook()).length, 3);
  assert.equal(withCurrentCategory([list[2]], back)[0], list[2]);
});

test('Lainnya tidak bisa dihapus dan kategori tidak bisa pindah ke dirinya sendiri', () => {
  assert.equal(removeCategory(kopi, 'Lainnya', KOPI), kopi);
  assert.equal(removeCategory(kopi, KOPI, KOPI), kopi);
  assert.equal(removeCategory(kopi, KOPI, 'Gaji & Usaha'), kopi);
});

test('batas anggaran kategori yang dihapus tidak ikut dihitung', () => {
  const budgets = [budget('Hiburan'), budget(KOPI, 70_000)];
  const items = removeCategory(kopi, 'Hiburan', 'Lainnya');
  assert.deepEqual(activeBudgets(budgets, categoryBook(items)).map((b) => b.category), [KOPI]);
  const result = computeBudgetOverview([budget(KOPI, 70_000)], [tx({ category: KOPI, amount: 20_000 }), tx({ category: PAW, amount: 5_000 })], '2026-12');
  assert.equal(result.statuses[0].spent, 20_000);
  assert.deepEqual(result.unbudgeted, [{ category: PAW, spent: 5_000 }]);
  assert.equal(result.remaining, 45_000);
});

test('kategori buatan sendiri dititipkan di lokasi dan terbaca lagi', () => {
  assert.deepEqual(cloudCategory(KOPI), { category: 'Lainnya', own: KOPI });
  assert.deepEqual(cloudCategory('Hiburan'), { category: 'Hiburan', own: undefined });
  const all = encodeLocation('Jl. Braga 1', -6.9, 107.6, 'Bandung', 'aovo1', KOPI);
  assert.equal(all, 'Jl. Braga 1 [kat:kabc123] [akun:aovo1] [wil:Bandung] [gps:-6.90000,107.60000]');
  assert.deepEqual(decodeLocation(all), { location: 'Jl. Braga 1', region: 'Bandung', accountId: 'aovo1', category: KOPI, lat: -6.9, lng: 107.6 });
  assert.deepEqual(decodeLocation(encodeLocation('', undefined, undefined, undefined, undefined, KOPI)), { location: '', category: KOPI });
  assert.equal(encodeLocation('Jl. A [kat:kabc123]'), 'Jl. A');
  assert.ok(encodeLocation('x'.repeat(160), -6.9, 107.6, 'y'.repeat(40), 'a'.repeat(24), KOPI).length <= 160);
  assert.equal(budgetCategory('kat-kabc123-2026-12', 'Lainnya'), KOPI);
  assert.equal(budgetCategory('bgt-1-abc', 'Hiburan'), 'Hiburan');
  assert.equal(budgetCategory('bgt-1-abc', 'aneh'), 'Lainnya');
});

test('pemasukan tidak bisa memakai kategori pengeluaran buatan sendiri', () => {
  assert.equal(tx({ type: 'income', category: KOPI }).category, 'Lainnya');
  assert.equal(tx({ category: KOPI }).category, KOPI);
  assert.equal(tx({ category: 'kategori aneh' as Category }).category, 'Lainnya');
});

test('isi tersimpan yang rusak dibuang', () => {
  const items = readCategories([
    { id: KOPI, name: 'Kopi', icon: 'bukan-ikon', color: 'merah' },
    { id: KOPI, name: 'Kembar', icon: 'kafe', color: '#123456' },
    { id: 'Lainnya', name: 'Bebas', icon: 'kafe', color: '#123456' },
    { id: 'Gaji & Usaha', name: 'Gajian', icon: 'gaji', color: '#123456' },
    { id: 'Hiburan', name: '', icon: 'donat', color: '#a88bb5', into: 'Entah' },
    { id: PAW, name: 'x'.repeat(60), icon: 'paw', color: '#123456', into: PAW },
    null,
  ]);
  assert.deepEqual(items.map((c) => [c.id, c.name.length <= 24, c.icon, c.into]), [
    [KOPI, true, 'lain', undefined],
    ['Hiburan', true, 'donat', 'Lainnya'],
    [PAW, true, 'paw', 'Lainnya'],
  ]);
  assert.equal(items[1].name, 'Hiburan');
  assert.equal(categoryBook(items).resolve('kzzzzzz'), 'Lainnya');
  assert.equal(readWealth({ items: [], accounts: [] })!.categories, undefined);
  assert.deepEqual(readWealth({ items: [], accounts: [], categories: kopi })!.categories, kopi);
});

test('cadangan membawa kategori, catatan, dan batasnya', () => {
  const full = data({ transactions: [tx({ category: KOPI })], budgets: [budget(KOPI)] }, removeCategory(kopi, 'Hiburan', KOPI));
  const back = readBackup(writeBackup(full, { exportedAt: '', username: '', photos: {} }), 'u2');
  assert.equal(back.transactions[0].category, KOPI);
  assert.deepEqual(back.budgets.map((b) => [b.id, b.category]), [['kat-kabc123-2026-12', KOPI]]);
  assert.deepEqual(back.wealth.categories, full.wealth.categories);
  assert.deepEqual(withoutDemo(full).wealth.categories, full.wealth.categories);
});

test('menggabungkan data: nama yang sama disatukan, kategori yang sudah ada tidak berubah', () => {
  const mine = data({ transactions: [tx({ id: 'm1', category: 'Hiburan' })], budgets: [budget(KOPI)] }, kopi);
  let items = saveCategory([], PAW, { name: 'kopi', icon: 'donat' });
  items = saveCategory(items, 'kbaru00', { name: 'Kucing', icon: 'paw' });
  items = saveCategory(items, 'Transportasi', { name: 'Ojek', icon: 'mobil' });
  items = removeCategory(items, 'Hiburan', 'kbaru00');
  const theirs = data(
    {
      transactions: [tx({ id: 'e1', category: PAW }), tx({ id: 'e2', category: 'Hiburan' }), tx({ id: 'e3', category: 'Transportasi' })],
      budgets: [budget(PAW, 9_000), budget('kbaru00', 8_000), budget('Hiburan', 7_000)],
    },
    items
  );
  const all = mergeData(mine, theirs);
  const book = categoryBook(all.wealth.categories);
  assert.deepEqual(all.transactions.map((t) => [t.id, book.name(t.category)]), [
    ['m1', 'Hiburan'], ['e1', 'Kopi'], ['e2', 'Kucing'], ['e3', 'Ojek'],
  ]);
  assert.deepEqual(all.budgets.map((b) => [b.id, book.name(b.category), b.limitAmount]), [
    ['kat-kabc123-2026-12', 'Kopi', 50_000], ['kat-kbaru00-2026-12', 'Kucing', 8_000],
  ]);
  // Dipulihkan dua kali tidak menggandakan apa pun
  const twice = mergeData(all, theirs);
  assert.equal(twice.transactions.length, 4);
  assert.deepEqual(twice.budgets, all.budgets);
  assert.deepEqual(twice.wealth.categories, all.wealth.categories);
});

test('laporan, insight, dan berkas CSV memakai nama yang tampil', () => {
  const items = saveCategory(kopi, 'Hiburan', { name: 'Main', icon: 'donat' });
  const list = [tx({ category: KOPI }), tx({ id: 't2', category: 'Hiburan' })];
  assert.deepEqual(computeCategoryRegionMatrix(list).rows.map((r) => r.category).sort(), ['Hiburan', KOPI].sort());
  const csv = buildTransactionsCsv(list, undefined, [], categoryBook(items).name);
  assert.ok(csv.includes('"Kopi"') && csv.includes('"Main"') && !csv.includes(KOPI));
  const { signals } = readCondition(
    { transactions: [tx({ category: KOPI, amount: 60_000 })], budgets: [budget(KOPI)], wealth: { ...emptyWealth(), categories: items } },
    '2026-12-20'
  );
  assert.ok(signals.some((s) => s.text.startsWith('Anggaran Kopi bulan ini lewat')), JSON.stringify(signals));
});

test('nama kategori buatan sendiri tidak ikut dikirim ke AI', () => {
  const list = Array.from({ length: 12 }, (_, i) => tx({ id: `t${i}`, category: i % 2 ? KOPI : 'Hiburan', date: `2026-12-${10 + i}` }));
  const facts = collectFacts({ transactions: list, budgets: [budget(KOPI)], goals: [], wealth: { ...emptyWealth(), categories: kopi } }, '2026-12-25');
  assert.deepEqual(facts.spending.map((s) => s.category), ['Hiburan']);
  assert.equal(facts.categories, 2);
  assert.equal(facts.other, 0);
  assert.equal(facts.budgets, 1);
  assert.ok(!JSON.stringify(facts).includes('Kopi') && !JSON.stringify(facts).includes(KOPI));
});
