import test from 'node:test';
import assert from 'node:assert/strict';
import { MAIN_ACCOUNT, accountBalances, findShortage, guessAccount, overdraftOf, readWealth, removeAccount, saveAccount } from './accounts';
import { emptyData, hasDemo, mergeData, readBackup, withoutDemo, writeBackup } from './backup';
import { cleanTransaction } from './clean';
import { buildTransactionsCsv, computeSummary } from './finance-utils';
import { decodeLocation, encodeLocation } from './geo';
import { computeNetWorthAt } from './insights';
import { createSeedBudgets, createSeedGoals, createSeedTransactions, createSeedWealth } from './seed-data';
import { BLUEPRINT_LIMITS, type WealthData } from './types';

const TODAY = '2026-12-29';
const wealth: WealthData = {
  accounts: [
    { id: MAIN_ACCOUNT, name: 'Cash', kind: 'cash', holder: '', number: '', opening: 100_000 },
    { id: 'bri', name: 'BRI', kind: 'bank', holder: 'Budi', number: '0123', opening: 1_000_000 },
  ],
  transfers: [{ id: 'f1', from: 'bri', to: MAIN_ACCOUNT, amount: 300_000, date: '2026-12-20', time: '10:00', notes: '' }],
  items: [],
};
const list = [
  cleanTransaction('t1', 'u', { amount: 50_000, date: '2026-12-21', category: 'Lainnya' }),
  cleanTransaction('t2', 'u', { type: 'income', amount: 500_000, date: '2026-12-22', accountId: 'bri', category: 'Gaji & Usaha' }),
  cleanTransaction('t3', 'u', { amount: 20_000, date: '2026-12-23', accountId: 'sudah-dihapus' }),
  cleanTransaction('t4', 'u', { amount: 999, date: '2027-01-05' }),
];
const balances = (w: WealthData) => Object.fromEntries(accountBalances(w, list, TODAY));

test('saldo akun mengikuti catatan dan transfer, totalnya sama dengan kekayaan tunai', () => {
  assert.deepEqual(balances(wealth), { utama: 330_000, bri: 1_200_000 });
  assert.equal(computeNetWorthAt(list, wealth, TODAY).cash, 1_530_000);
});

test('saldo minus terhitung sebagai utang, dan lunas saat terisi lagi', () => {
  const spent = [...list, cleanTransaction('t5', 'u', { amount: 400_000, date: TODAY })];
  const minus = computeNetWorthAt(spent, wealth, TODAY);
  assert.deepEqual(minus, { cash: 1_200_000, savings: 0, assets: 0, debts: 70_000, net: 1_130_000 });
  assert.equal(overdraftOf(accountBalances(wealth, spent, TODAY)), 70_000);
  const paid = { ...wealth, transfers: [...wealth.transfers, { id: 'f2', from: 'bri', to: MAIN_ACCOUNT, amount: 70_000, date: TODAY, time: '09:00', notes: '' }] };
  assert.deepEqual(computeNetWorthAt(spent, paid, TODAY), { cash: 1_130_000, savings: 0, assets: 0, debts: 0, net: 1_130_000 });
});

test('kekurangan saldo sebelum uang keluar', () => {
  const ask = (amount: number, more: object = {}, id?: string, w = wealth) =>
    findShortage(w, list, { amount, date: TODAY, ...more }, TODAY, id);
  assert.equal(ask(330_000), null);
  const cash = ask(330_001)!;
  assert.deepEqual([cash.account.id, cash.balance, cash.short, cash.sources.map((a) => a.account.id)], [MAIN_ACCOUNT, 330_000, 1, ['bri']]);
  // Akun lain yang tidak cukup tidak ditawarkan, begitu juga tujuan transfernya
  assert.deepEqual(ask(5_000_000)!.sources, []);
  assert.deepEqual(ask(330_001, { to: 'bri' })!.sources, []);
  // Yang sudah minus: hanya bagian catatan ini yang perlu ditutup
  const low: WealthData = { ...wealth, accounts: [{ ...wealth.accounts[0], opening: -300_000 }, wealth.accounts[1]] };
  assert.deepEqual([ask(20_000, {}, undefined, low)!.balance, ask(20_000, {}, undefined, low)!.short], [-70_000, 20_000]);
  // Mengubah catatan tanpa menambah minus tidak ditanya lagi
  assert.equal(ask(50_000, {}, 't1', low), null);
  assert.equal(ask(40_000, {}, 't1', low), null);
  assert.equal(ask(60_000, {}, 't1', low)!.short, 60_000);
  assert.equal(ask(300_000, { accountId: 'bri', to: MAIN_ACCOUNT }, 'f1'), null);
  // Catatan untuk nanti dihitung dengan saldo pada harinya
  assert.equal(ask(329_500, { date: '2027-01-06' })!.short, 499);
});

test('transfer tidak terhitung sebagai pemasukan atau pengeluaran', () => {
  assert.equal(computeSummary(list).totalIncome, 500_000);
  assert.equal(computeSummary(list).totalExpense, 70_999);
});

test('nominal akun yang diubah menjadi saldo saat ini', () => {
  const input = { name: 'BRI Simpedes', kind: 'bank' as const, holder: 'Budi', number: '0123' };
  assert.equal(balances(saveAccount(wealth, list, TODAY, 'bri', { ...input, balance: 5_000_000 })).bri, 5_000_000);
  assert.equal(balances(saveAccount(wealth, list, TODAY, 'baru', { ...input, balance: 70_000 })).baru, 70_000);
});

test('menghapus akun memindahkan saldonya ke akun utama tanpa mengubah total', () => {
  const next = removeAccount(wealth, 'bri');
  assert.deepEqual(balances(next), { utama: 1_530_000 });
  assert.equal(next.transfers.length, 0);
  assert.equal(removeAccount(wealth, MAIN_ACCOUNT), wealth);
});

test('data versi lama menjadi satu akun Cash', () => {
  const old = readWealth({ openingBalance: 9_500_000, items: [{ id: 'a', name: 'Emas', kind: 'asset', values: [{ date: '2026-12-01', value: 5 }] }] });
  assert.equal(old?.accounts.length, 1);
  assert.equal(old?.accounts[0].opening, 9_500_000);
  assert.equal(old?.items[0].name, 'Emas');
  assert.equal(readWealth('rusak'), null);
  const broken = readWealth({ accounts: [{ id: 'x', name: '', kind: 'aneh', opening: 'abc' }], transfers: [{ id: 'f', from: 'x', to: 'hilang', amount: 5, date: '2026-12-01' }] });
  assert.deepEqual(broken?.accounts.map((a) => [a.id, a.kind, a.opening]), [['utama', 'cash', 0], ['x', 'other', 0]]);
  assert.equal(broken?.transfers.length, 0);
});

test('akun ikut tersimpan di kolom lokasi dan terbaca kembali', () => {
  const raw = encodeLocation('Kopi Klotok', -7.70001, 110.40002, 'Sleman', 'bri');
  assert.deepEqual(decodeLocation(raw), { location: 'Kopi Klotok', region: 'Sleman', accountId: 'bri', lat: -7.70001, lng: 110.40002 });
  assert.deepEqual(decodeLocation(encodeLocation('', undefined, undefined, undefined, 'bri')), { location: '', accountId: 'bri' });
  assert.ok(encodeLocation('a'.repeat(300), -7.7, 110.4, 'b'.repeat(80), 'c'.repeat(24)).length <= BLUEPRINT_LIMITS.locationMax);
});

test('catatan dengan nilai tidak sah dirapikan, bukan memakai tanggal lama', () => {
  const t = cleanTransaction('t', 'u', { type: 'income', category: 'Hiburan', date: 'kemarin', time: '99:99', amount: -5 });
  assert.equal(t.category, 'Lainnya');
  assert.match(t.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.notEqual(t.date, '2026-12-27');
  assert.equal(t.time, '12:00');
  assert.equal(t.amount, 1);
});

test('CSV memuat akun dan transfer', () => {
  const csv = buildTransactionsCsv(list.slice(0, 2), { ...wealth, goals: [] }, wealth.transfers).split('\n');
  assert.equal(csv.length, 4);
  assert.match(csv[1], /"BRI"/);
  assert.match(csv[3], /"Transfer";"Transfer antar akun";"BRI ke Cash"/);
});

test('cadangan bolak-balik utuh dan berkas asing ditolak', () => {
  const data = { transactions: createSeedTransactions('a'), budgets: createSeedBudgets('a'), goals: createSeedGoals('a'), wealth: createSeedWealth() };
  const photos = { 'seed-tx-001': 'data:image/jpeg;base64,AAAA', jahat: 'https://contoh.test/x.jpg' };
  const back = readBackup(writeBackup(data, { exportedAt: 'kini', username: 'Budi', photos }), 'b');
  assert.deepEqual(back.transactions, data.transactions.map((t) => ({ ...t, ownerId: 'b' })));
  assert.deepEqual(back.budgets, data.budgets.map((t) => ({ ...t, ownerId: 'b' })));
  assert.deepEqual(back.goals, data.goals.map((t) => ({ ...t, ownerId: 'b' })));
  assert.deepEqual(back.wealth, data.wealth);
  assert.deepEqual(Object.keys(back.photos), ['seed-tx-001']);
  assert.throws(() => readBackup('{"app":"lain"}', 'b'), /bukan cadangan CuanChill/);
  assert.throws(() => readBackup('bukan json', 'b'), /bukan cadangan CuanChill/);
  assert.throws(() => readBackup('{"app":"cuanchill","version":9}', 'b'), /lebih baru/);
});

test('menggabungkan cadangan tidak menggandakan catatan', () => {
  const data = { ...emptyData(), transactions: list, wealth };
  assert.deepEqual(mergeData(data, data), data);
  assert.deepEqual(mergeData(emptyData(), data).wealth.accounts, wealth.accounts);
});

test('data contoh disisihkan, catatan sendiri tetap ikut', () => {
  const demo = { transactions: createSeedTransactions(), budgets: createSeedBudgets(), goals: createSeedGoals(), wealth: createSeedWealth() };
  const none = withoutDemo(demo);
  assert.equal(hasDemo(demo.transactions), true);
  assert.deepEqual([none.transactions, none.budgets, none.goals, none.wealth.items, none.wealth.transfers], [[], [], [], [], []]);
  assert.deepEqual(none.wealth.accounts.map((a) => [a.id, a.opening]), [['utama', 0]]);
  const mine = withoutDemo({ ...demo, transactions: [...demo.transactions, { ...list[0], accountId: 'contoh-bri' }] });
  assert.deepEqual([mine.transactions.length, mine.wealth.accounts.length], [1, 2]);
});

test('saldo akun contoh tidak pernah minus', () => {
  for (const [, value] of accountBalances(createSeedWealth(), createSeedTransactions(), '9999-12-31')) assert.ok(value > 0);
});

test('akun ditebak dari metode bayar, diutamakan yang saldonya cukup', () => {
  const [cash, bri] = wealth.accounts;
  const ovo = { ...bri, id: 'ovo', name: 'OVO', kind: 'ewallet' as const };
  const bca = { ...bri, id: 'bca', name: 'BCA' };
  const saldo = new Map([[cash.id, 100_000], ['bri', 20_000], ['bca', 900_000], ['ovo', 50_000]]);
  const pick = (method: Parameters<typeof guessAccount>[2], amount: number, accounts = [cash, bri, bca, ovo]) =>
    guessAccount(accounts, saldo, method, amount).name;
  assert.equal(pick('Tunai', 500_000), 'Cash');
  assert.equal(pick('Kartu Debit', 10_000), 'BRI');
  assert.equal(pick('Kartu Debit', 80_000), 'BCA');
  assert.equal(pick('QRIS', 40_000), 'OVO');
  assert.equal(pick('QRIS', 80_000), 'BCA');
  assert.equal(pick('E-Wallet', 80_000, [cash]), 'Cash');
});
