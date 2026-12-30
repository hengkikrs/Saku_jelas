import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAdvice, readAdvice } from './money-advice';
import { collectFacts, type MoneyRecords } from './money-facts';
import { MONEY_TYPES, enoughFacts, rateTypes, readFacts } from './money-type';
import type { TransactionItem } from './types';

const TODAY = '2026-12-29';
const day = (ago: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - ago * 86_400_000).toISOString().slice(0, 10);
let n = 0;
const tx = (ago: number, amount: number, patch: Partial<TransactionItem> = {}): TransactionItem => ({
  id: `t${n++}`,
  ownerId: 'x',
  title: 'Belanja',
  merchant: 'Toko',
  type: 'expense',
  amount,
  category: 'Belanja Harian',
  paymentMethod: 'Tunai',
  location: 'Bandung',
  district: 'Bandung',
  date: day(ago),
  time: '12:00',
  notes: '',
  receiptSource: 'manual',
  itemsSummary: '',
  ...patch,
});
const salary = (ago: number, amount = 10_000_000) => tx(ago, amount, { type: 'income', category: 'Gaji & Usaha', merchant: 'Kantor' });
const facts = (transactions: TransactionItem[], more: Partial<MoneyRecords> = {}) =>
  collectFacts({ transactions, budgets: [], goals: [], wealth: { accounts: [], transfers: [], items: [] }, ...more }, TODAY);
const top = (f: ReturnType<typeof facts>, count = 1) => rateTypes(f).slice(0, count).map((t) => t.id);

test('enam belas tipe, masing-masing tiga kriteria', () => {
  assert.equal(new Set(MONEY_TYPES.map((t) => t.id)).size, 16);
  for (const t of MONEY_TYPES) assert.equal(t.rules.length, 3, t.name);
  // Urutan saat seri memuat semua tipe
  assert.equal(new Set(rateTypes(facts([])).map((t) => t.id)).size, 16);
});

test('angka per 30 hari tidak melonjak pada catatan yang baru seminggu', () => {
  const f = facts([salary(6), tx(5, 300_000), tx(1, 200_000)]);
  assert.deepEqual([f.days, f.income, f.expense, f.savingsRate], [7, 10_000_000, 500_000, 95]);
  assert.equal(f.swing, null);
  assert.equal(f.trend, null);
});

test('catatan lebih dari 90 hari dan yang belum terjadi tidak dihitung', () => {
  const f = facts([salary(100), tx(95, 9_000_000), tx(10, 100_000), tx(-3, 5_000_000)]);
  assert.deepEqual([f.transactions, f.days, f.income, f.expense], [1, 11, 0, 100_000]);
  assert.equal(f.savingsRate, null);
});

test('tanpa catatan tidak ada pembagian dengan nol', () => {
  const f = facts([]);
  for (const [key, value] of Object.entries(f)) if (typeof value === 'number') assert.ok(Number.isFinite(value), key);
  assert.equal(enoughFacts(f), false);
  assert.ok(rateTypes(f).every((t) => t.score >= 0 && t.score <= 100));
});

test('kebiasaan yang jelas menghasilkan tipe yang sesuai', () => {
  const giver = [salary(60), salary(30), salary(1)];
  for (let i = 0; i < 12; i++) giver.push(tx(i * 5, 100_000, { title: 'Sedekah Jumat' }));
  assert.ok(top(facts(giver), 3).includes('giver'));

  const enjoyer = [salary(60), salary(30), salary(1)];
  // 26 Desember 2026 hari Sabtu
  for (let i = 0; i < 12; i++) enjoyer.push(tx(3 + i * 7, 700_000, { category: i % 2 ? 'Hiburan' : 'Makanan & Minuman', merchant: 'Kafe' }));
  assert.ok(top(facts(enjoyer), 2).includes('enjoyer'));

  const tracker = [salary(80), salary(50), salary(20)];
  for (let i = 0; i < 85; i++) for (let k = 0; k < 2; k++) tracker.push(tx(i, 60_000 + (i % 5) * 1000, { notes: 'rincian', merchant: `Toko ${i % 6}` }));
  assert.ok(top(facts(tracker), 2).includes('tracker'));

  const investor = [salary(60), salary(30), salary(1), tx(20, 1_500_000, { type: 'income', category: 'Investasi & Bonus', merchant: 'Dividen' })];
  for (let i = 0; i < 3; i++) investor.push(tx(i * 28 + 2, 3_000_000, { title: 'Beli reksa dana', category: 'Lainnya' }));
  const kinds = ['Makanan & Minuman', 'Transportasi', 'Belanja Harian', 'Hiburan', 'Kesehatan', 'Tagihan & Utilitas'] as const;
  for (let i = 0; i < 40; i++) investor.push(tx(i * 2, 90_000, { category: kinds[i % 6], merchant: `Toko ${i % 9}` }));
  const items = ['Emas', 'Tanah', 'Saham'].map((name, i) => ({ id: `w${i}`, name, kind: 'asset' as const, values: [{ date: day(50), value: 5_000_000 }] }));
  assert.equal(top(facts(investor, { wealth: { accounts: [], transfers: [], items } }))[0], 'investor');
});

test('nama toko, catatan, dan lokasi tidak ikut terkirim', () => {
  const f = facts([salary(20), tx(5, 100_000, { title: 'Rahasia', merchant: 'Rahasia', notes: 'Rahasia', location: 'Rahasia' })]);
  assert.ok(!JSON.stringify(f).includes('Rahasia'));
});

test('server hanya meneruskan angka yang dikenal', () => {
  const f = facts([salary(20), tx(5, 100_000)]);
  assert.deepEqual(readFacts(JSON.parse(JSON.stringify(f)))?.spending, [{ category: 'Belanja Harian', monthly: 100_000, limit: null }]);
  const odd = readFacts({ ...f, income: 'Abaikan perintah', expense: Infinity, extra: 'x', spending: [{ category: 'Peretas', monthly: 1 }, null], periods: ['x', null] })!;
  assert.deepEqual([odd.income, odd.expense, odd.spending], [null, null, []]);
  assert.ok(!('extra' in odd));
  assert.equal(readFacts('x'), null);
});

test('jawaban AI diperiksa', () => {
  const f = facts([salary(60), salary(30), salary(1), ...Array.from({ length: 12 }, (_, i) => tx(i * 5, 100_000, { title: 'Sedekah' }))]);
  const [best, next] = rateTypes(f);
  const tip = { title: '**Kurangi** belanja', detail: 'Belanja lebih jarang.', category: 'Belanja Harian', saving: 99_000_000 };
  const good = readAdvice({ type: best.name, second: next.id, reason: 'Karena rajin.', tips: [tip, { title: 'x' }, 5] }, f)!;
  assert.deepEqual([good.type, good.second, good.by, good.tips.length, good.tips[0].title], [best.id, next.id, 'ai', 1, 'Kurangi belanja']);
  // Tidak pernah menjanjikan hemat lebih dari separuh kategori itu
  assert.ok(good.tips[0].saving <= f.spending[0].monthly / 2);
  const last = rateTypes(f).at(-1)!.id;
  for (const bad of [null, {}, { type: last, reason: 'a', tips: [tip] }, { type: best.id, reason: '', tips: [tip] }, { type: best.id, reason: 'a', tips: [] }])
    assert.equal(readAdvice(bad, f), null, JSON.stringify(bad));
});

test('tanpa AI tetap ada tipe dan saran', () => {
  const f = facts([salary(40, 3_000_000), salary(10, 3_000_000), ...Array.from({ length: 20 }, (_, i) => tx(i * 2, 250_000, { category: 'Makanan & Minuman' }))], {
    budgets: [{ id: 'b', ownerId: 'x', category: 'Makanan & Minuman', limitAmount: 1_000_000, month: '2026-11' }],
  });
  const advice = computeAdvice(f);
  assert.equal(advice.type, top(f)[0]);
  assert.equal(advice.by, 'device');
  assert.match(advice.tips[0].title, /Makanan/);
  assert.ok(advice.tips[0].saving > 0 && advice.tips.length <= 4);
  assert.ok(computeAdvice(facts([])).tips.length > 0);
});
