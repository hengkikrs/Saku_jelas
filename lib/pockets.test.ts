import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  accountBalances,
  breaksPocket,
  emptyWealth,
  pocketBalances,
  plannedFor,
  pocketRef,
  pocketRoom,
  readWealth,
  savedAmount,
  transferLabel,
} from './accounts';
import { readBackup, withoutDemo, writeBackup, type UserData } from './backup';
import { readCondition } from './condition';
import { buildTransactionsCsv } from './finance-utils';
import { computeNetWorthAt } from './insights';
import { collectFacts } from './money-facts';
import { applyChanges, type Change } from './sync-data';
import type { AccountItem, GoalItem, TransferItem, WealthData } from './types';

const TODAY = '2026-12-30';
const LIBURAN = pocketRef('liburan');
const account = (id: string, name: string, opening: number): AccountItem => ({ id, name, kind: 'bank', holder: '', number: '', opening });
const goal = (id = 'liburan', currentAmount = 0): GoalItem => ({
  id, ownerId: 'a', name: 'Liburan', targetAmount: 1_000_000, currentAmount, deadline: '', color: 'sky',
});
const move = (id: string, from: string, to: string, amount: number, date = TODAY): TransferItem => ({
  id, from, to, amount, date, time: '09:00', notes: '',
});
const wealth = (...transfers: TransferItem[]): WealthData => ({
  ...emptyWealth(),
  accounts: [account('utama', 'Cash', 200_000), account('bri', 'BRI', 800_000)],
  transfers,
});
const data = (over: Partial<UserData> = {}): UserData => ({ transactions: [], budgets: [], goals: [goal()], wealth: wealth(), ...over });
const saldo = (w: WealthData, date = TODAY) => Object.fromEntries(accountBalances(w, [], date));

test('setoran kantong mengurangi saldo akun asalnya dan mengisi kantongnya', () => {
  const next = applyChanges(data(), [{ do: 'putTransfer', item: move('s1', 'bri', LIBURAN, 300_000) }]);
  assert.deepEqual(saldo(next.wealth), { utama: 200_000, bri: 500_000 });
  assert.equal(pocketBalances(next.wealth.transfers, TODAY).get('liburan'), 300_000);
  assert.equal(savedAmount(next.wealth.transfers), 300_000);
});

test('uang yang diambil kembali mengurangi yang ditabung, transfer antar akun tidak mengubahnya', () => {
  const w = wealth(
    move('s1', 'bri', LIBURAN, 300_000),
    move('a1', LIBURAN, 'utama', 120_000),
    move('t1', 'bri', 'utama', 50_000),
    move('p1', LIBURAN, pocketRef('laptop'), 80_000)
  );
  assert.equal(savedAmount(w.transfers), 180_000);
  assert.deepEqual(saldo(w), { utama: 370_000, bri: 450_000 });
  assert.deepEqual(Object.fromEntries(pocketBalances(w.transfers, TODAY)), { liburan: 100_000, laptop: 80_000 });
});

test('setoran bertanggal nanti belum memotong saldo dan belum mengisi kantong', () => {
  const w = wealth(move('s1', 'bri', LIBURAN, 300_000, '2027-01-05'));
  assert.equal(saldo(w).bri, 800_000);
  assert.equal(pocketBalances(w.transfers, TODAY).get('liburan') ?? 0, 0);
});

test('isi kantong yang sudah diambil tidak bisa dihapus setorannya', () => {
  const list = [move('s1', 'bri', LIBURAN, 300_000), move('a1', LIBURAN, 'utama', 200_000)];
  assert.equal(breaksPocket(list, 's1', null, TODAY), 'liburan');
  assert.equal(breaksPocket(list, 's1', move('s1', 'bri', LIBURAN, 199_999), TODAY), 'liburan');
  assert.equal(breaksPocket(list, 's1', move('s1', 'bri', LIBURAN, 200_000), TODAY), null);
  assert.equal(breaksPocket(list, 'a1', null, TODAY), null);
  assert.equal(breaksPocket(list, undefined, move('a2', LIBURAN, 'bri', 100_001), TODAY), 'liburan');
  assert.equal(breaksPocket(list, undefined, move('a2', LIBURAN, 'bri', 100_000), TODAY), null);
  // Diambil hari ini, padahal setorannya baru besok
  assert.equal(breaksPocket([move('s1', 'bri', LIBURAN, 50, '2026-12-31')], undefined, move('a1', LIBURAN, 'bri', 50), TODAY), 'liburan');
});

test('kantong tidak bisa minus di tanggal yang sudah lewat atau belum tiba', () => {
  const list = [move('s1', 'bri', LIBURAN, 300_000, '2026-12-15'), move('a1', LIBURAN, 'utama', 200_000, '2026-12-25')];
  // Diambil sebelum setoran pertamanya
  assert.equal(breaksPocket(list, undefined, move('a2', LIBURAN, 'bri', 50_000, '2026-12-10'), TODAY), 'liburan');
  // Setelah tanggal 15 masih cukup, tetapi pengambilan tanggal 25 menjadi lebih dari isinya
  assert.equal(breaksPocket(list, undefined, move('a2', LIBURAN, 'bri', 150_000, '2026-12-16'), TODAY), 'liburan');
  assert.equal(breaksPocket(list, undefined, move('a2', LIBURAN, 'bri', 100_000, '2026-12-16'), TODAY), null);
  // Setorannya dimundurkan melewati pengambilannya
  assert.equal(breaksPocket(list, 's1', move('s1', 'bri', LIBURAN, 300_000, '2026-12-26'), TODAY), 'liburan');
  assert.equal(breaksPocket(list, 's1', move('s1', 'bri', LIBURAN, 300_000, '2026-12-24'), TODAY), null);
  assert.deepEqual(['2026-12-10', '2026-12-16', TODAY].map((date) => pocketRoom(list, 'liburan', date)), [0, 100_000, 100_000]);
  // Yang sudah telanjur minus tidak menghalangi perubahan lain
  const old = [move('a0', LIBURAN, 'utama', 10_000, '2026-12-01'), ...list];
  assert.equal(breaksPocket(old, undefined, move('s2', 'bri', LIBURAN, 5_000), TODAY), null);
});

test('setoran yang belum tiba tanggalnya dikenali saat kantong dihapus', () => {
  const list = [
    move('s1', 'bri', LIBURAN, 300_000),
    move('s2', 'bri', LIBURAN, 50_000, '2027-01-05'),
    move('a1', LIBURAN, 'utama', 20_000, '2027-02-05'),
    move('s3', 'bri', pocketRef('laptop'), 50_000, '2027-01-05'),
  ];
  assert.deepEqual(plannedFor(list, 'liburan', TODAY).map((t) => t.id), ['s2', 'a1']);
});

test('tanda uang lama ikut tersimpan, hanya pada setoran ke kantong', () => {
  const w = wealth({ ...move('s1', 'bri', LIBURAN, 400_000), settles: true }, { ...move('t1', 'bri', 'utama', 5), settles: true });
  const back = readWealth(JSON.parse(JSON.stringify(w)))!;
  assert.deepEqual(Object.fromEntries(back.transfers.map((t) => [t.id, t.settles])), { s1: true, t1: undefined });
});

test('kantong dihapus: semua uangnya kembali ke akun yang dipilih dan totalnya tetap', () => {
  const before = data({ wealth: wealth(move('s1', 'bri', LIBURAN, 300_000), move('a1', LIBURAN, 'utama', 100_000)) });
  const next = applyChanges(before, [{ do: 'dropGoal', id: 'liburan', into: 'bri' }]);
  assert.equal(next.goals.length, 0);
  assert.deepEqual(saldo(next.wealth), { utama: 300_000, bri: 700_000 });
  assert.equal(pocketBalances(next.wealth.transfers, TODAY).size, 0);
  // Akun tujuannya sudah dihapus perangkat lain, atau perubahannya berasal dari versi lama
  for (const change of [{ do: 'dropGoal', id: 'liburan', into: 'hilang' }, { do: 'dropGoal', id: 'liburan' }] satisfies Change[]) {
    assert.deepEqual(saldo(applyChanges(before, [change]).wealth), { utama: 500_000, bri: 500_000 });
  }
});

test('setoran ke kantong yang keburu dihapus perangkat lain tetap di akunnya', () => {
  const next = applyChanges(data(), [
    { do: 'dropGoal', id: 'liburan', into: 'bri' },
    { do: 'putTransfer', item: move('s1', 'bri', LIBURAN, 300_000) },
  ]);
  assert.deepEqual(saldo(next.wealth), { utama: 200_000, bri: 800_000 });
  assert.equal(next.wealth.transfers.length, 0);
});

test('kantong baru dan isi pertamanya tersimpan bersama', () => {
  const next = applyChanges(data({ goals: [] }), [
    { do: 'putGoal', item: goal('baru') },
    { do: 'putTransfer', item: move('s1', 'bri', pocketRef('baru'), 50_000) },
  ]);
  assert.equal(pocketBalances(next.wealth.transfers, TODAY).get('baru'), 50_000);
});

test('uang lama di kantong pindah menjadi setoran tanpa mengubah isi kantongnya', () => {
  const next = applyChanges(data({ goals: [goal('liburan', 400_000)] }), [
    { do: 'putTransfer', item: move('s1', 'bri', LIBURAN, 400_000) },
    { do: 'fillGoal', id: 'liburan', amount: -400_000 },
  ]);
  assert.equal(next.goals[0].currentAmount, 0);
  assert.equal(pocketBalances(next.wealth.transfers, TODAY).get('liburan'), 400_000);
  assert.equal(saldo(next.wealth).bri, 400_000);
});

test('akun yang dihapus: setoran darinya tetap di kantong dan total uang tidak berubah', () => {
  const next = applyChanges(data({ wealth: wealth(move('s1', 'bri', LIBURAN, 300_000)) }), [{ do: 'dropAccount', id: 'bri' }]);
  assert.deepEqual(saldo(next.wealth), { utama: 700_000 });
  assert.equal(pocketBalances(next.wealth.transfers, TODAY).get('liburan'), 300_000);
});

test('penyimpanan dan cadangan membawa setoran; setoran ke kantong yang tidak ada dibuang', () => {
  const w = wealth(move('s1', 'bri', LIBURAN, 300_000), move('s2', 'bri', pocketRef('hilang'), 90_000));
  assert.deepEqual(readWealth(JSON.parse(JSON.stringify(w)))!.transfers.map((t) => t.id).sort(), ['s1', 's2']);
  assert.equal(readWealth({ ...w, transfers: [move('x', 'bri', 'kantong:', 5), move('y', 'bri', 'kantong:a b', 5)] })!.transfers.length, 0);
  const back = readBackup(writeBackup(data({ wealth: w }), { exportedAt: '', username: '', photos: {} }), 'b');
  assert.deepEqual(back.wealth.transfers.map((t) => t.id), ['s1']);
});

test('data contoh dibuang, tetapi kantong contoh yang sudah diisi sendiri tetap ikut', () => {
  const kept = withoutDemo(
    data({
      goals: [goal('seed-g-1', 21_500_000), goal('seed-g-2')],
      wealth: wealth(move('seed-tf-9', 'bri', pocketRef('seed-g-1'), 1_000), move('s1', 'bri', pocketRef('seed-g-1'), 300_000)),
    })
  );
  assert.deepEqual(kept.goals.map((g) => [g.id, g.currentAmount]), [['seed-g-1', 0]]);
  assert.deepEqual(kept.wealth.transfers.map((t) => t.id), ['s1']);
});

test('nama, CSV, kekayaan bersih, dan tipe keuangan mengenal kantong', () => {
  const w = wealth(move('s1', 'bri', LIBURAN, 300_000));
  const names = { accounts: w.accounts, goals: [goal()] };
  assert.equal(transferLabel(w.transfers[0], names), 'BRI ke kantong Liburan');
  assert.equal(transferLabel(move('a', LIBURAN, 'utama', 1), names), 'Kantong Liburan ke Cash');
  const csv = buildTransactionsCsv([], names, w.transfers);
  assert.ok(csv.includes('"Isi kantong tabungan";"BRI ke kantong Liburan"'), csv);
  assert.deepEqual(computeNetWorthAt([], w, TODAY), { cash: 700_000, savings: 300_000, assets: 0, debts: 0, net: 1_000_000 });
  const facts = collectFacts({ transactions: [], budgets: [], goals: [goal()], wealth: w }, TODAY);
  assert.deepEqual([facts.goalProgress, facts.transfers], [30, 0]);
});

test('menabung tidak membuat keadaan keuangan tampak memburuk', () => {
  const tx = (id: string, type: 'income' | 'expense', amount: number, date: string) => ({
    id, ownerId: 'a', title: 'x', merchant: 'x', type, amount, category: type === 'income' ? 'Gaji & Usaha' : 'Belanja Harian',
    paymentMethod: 'Tunai', location: '', district: 'Lainnya', date, time: '08:00', notes: '', receiptSource: 'manual', itemsSummary: '',
  }) as const;
  const transactions = [
    tx('1', 'income', 900_000, '2026-12-01'), tx('2', 'expense', 100_000, '2026-12-05'), tx('3', 'expense', 100_000, '2026-12-12'),
    tx('4', 'expense', 50_000, '2026-12-20'), tx('5', 'expense', 50_000, '2026-12-28'),
  ];
  const read = (w: WealthData) => readCondition({ transactions: [...transactions], budgets: [], wealth: w }, TODAY);
  const all = wealth(move('s1', 'bri', LIBURAN, 800_000), move('s2', 'utama', LIBURAN, 800_000));
  assert.equal(read(all).mood, read(wealth()).mood);
  assert.ok(read(all).signals.some((s) => s.text.startsWith('Saldo dan tabungan cukup untuk')), JSON.stringify(read(all).signals));
});
