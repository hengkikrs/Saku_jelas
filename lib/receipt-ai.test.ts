import test from 'node:test';
import assert from 'node:assert/strict';
import { readAiReceipt, rupiah } from './receipt-ai';

const now = new Date(2026, 11, 29, 14, 5);
const base = {
  merchant: 'ALFAMART KEMANG',
  address: 'JL. KEMANG RAYA NO. 10, JAKARTA SELATAN',
  date: '2026-12-28',
  time: '19:42:10',
  items: [
    { name: 'INDOMIE GORENG', qty: 2, price: 7000 },
    { name: 'TEH BOTOL', qty: 1, price: '5.500' },
  ],
  subtotal: 12500,
  tax: 0,
  service: 0,
  discount: 0,
  total: 12500,
  cash: 20000,
  change: 7500,
  paymentMethod: 'Tunai',
  category: 'Belanja Harian',
};

test('angka dalam berbagai tulisan', () => {
  assert.deepEqual(
    [12500, '12.500', 'Rp 12.500,00', '12,500.00', 'Rp12.500,-', -500, null, 'x', 1e15, 12500.4].map(rupiah),
    [12500, 12500, 12500, 12500, 12500, 500, 0, 0, 100000000000, 12500]
  );
});

test('struk lengkap', () => {
  const r = readAiReceipt(base, now)!;
  assert.equal(r.merchant, 'Alfamart Kemang');
  assert.equal(r.title, 'Indomie Goreng & Teh Botol');
  assert.equal(r.district, 'Jakarta Selatan');
  assert.deepEqual([r.date, r.time, r.total, r.category, r.paymentMethod], ['2026-12-28', '19:42', 12500, 'Belanja Harian', 'Tunai']);
  assert.deepEqual([r.confidence, r.missing, r.items.length], ['tinggi', [], 2]);
});

test('keyakinan mengikuti hitungan struknya, bukan kata AI', () => {
  const by = (patch: object) => readAiReceipt({ ...base, cash: 0, change: 0, ...patch }, now)!.confidence;
  assert.equal(by({ total: 21500 }), 'rendah');
  assert.equal(by({ total: 13750, tax: 1250 }), 'tinggi');
  assert.equal(by({ total: 11500, discount: 1000 }), 'tinggi');
  assert.equal(by({ total: 12550 }), 'sedang');
  assert.equal(by({ total: 21500, cash: 50000, change: 28500 }), 'tinggi');
  assert.equal(by({ items: [], subtotal: 0 }), 'sedang');
  assert.equal(by({ total: 0 }), 'rendah');
});

test('isian di luar pilihan dan tanggal mustahil', () => {
  const r = readAiReceipt({ ...base, category: 'Snack', paymentMethod: 'Barter', date: '2027-01-02', merchant: '' }, now)!;
  assert.deepEqual([r.category, r.paymentMethod, r.date, r.time], ['Lainnya', 'Tunai', '2026-12-29', '19:42']);
  assert.deepEqual(r.missing, ['merchant', 'date']);
  const old = readAiReceipt({ ...base, date: '1999-01-02', time: 'sore' }, now)!;
  assert.deepEqual([old.date, old.time], ['2026-12-29', '14:05']);
  const never = readAiReceipt({ ...base, date: '2026-02-31' }, now)!;
  assert.deepEqual([never.date, never.missing], ['2026-12-29', ['date']]);
  const clock = (time: unknown) => readAiReceipt({ ...base, time }, now)!.time;
  assert.deepEqual(['9:05', '09.05', '19:42:10', '9:05 PM', '25:10', '9:5'].map(clock), ['09:05', '09:05', '19:42', '12:00', '12:00', '12:00']);
});

test('titik ribuan yang disalin sebagai desimal', () => {
  const items = [{ name: 'Kopi', qty: 1, price: 12.5 }, { name: 'Roti', qty: 1, price: 15 }];
  const r = readAiReceipt({ ...base, items, subtotal: 27.5, total: 27.5, cash: 50, change: 22.5 }, now)!;
  assert.deepEqual([r.total, r.items.map((i) => i.price), r.confidence], [27500, [12500, 15000], 'tinggi']);
  // Ada angka ribuan yang utuh: pecahannya hanya sisa hitungan, bukan titik ribuan
  assert.equal(readAiReceipt({ ...base, tax: 0.4 }, now)!.total, 12500);
});

test('bukan struk atau jawaban rusak', () => {
  for (const answer of [null, 'halo', 5, [], {}, { merchant: '', total: 0, items: [] }, { items: 'x', total: {} }])
    assert.equal(readAiReceipt(answer, now), null, JSON.stringify(answer));
});

test('uang tunai yang tersalin sebagai total', () => {
  const read = (patch: object) => readAiReceipt({ ...base, ...patch }, now)!;
  assert.deepEqual([read({ total: 20000 }).total, read({ total: 20000 }).confidence], [12500, 'tinggi']);
  assert.equal(read({ total: 20000, cash: 0 }).total, 12500);
  assert.equal(read({ total: 12500, cash: 12500, change: 0 }).total, 12500);
  assert.equal(read({ total: 20000, cash: 20000, change: 0 }).total, 20000);
  // Totalnya sudah cocok dengan barangnya, jadi yang salah salin uang tunainya
  assert.equal(read({ total: 12500, cash: 12500, change: 5000 }).total, 12500);
  // Tidak ada yang cocok: jangan menebak
  assert.equal(read({ total: 20000, change: 3000 }).total, 20000);
});

test('harga satuan dijadikan harga baris hanya bila jumlahnya cocok', () => {
  const items = [
    { name: 'INDOMIE GORENG', qty: 2, price: 3500 },
    { name: 'TEH BOTOL', qty: 1, price: 5500 },
  ];
  const prices = (patch: object) => readAiReceipt({ ...base, ...patch }, now)!.items.map((i) => i.price);
  assert.deepEqual(prices({ items }), [7000, 5500]);
  assert.deepEqual(prices({ items, subtotal: 9000 }), [3500, 5500]);
  // Subtotalnya salah baca, tetapi totalnya membuktikan harga barisnya
  assert.deepEqual(prices({ items, subtotal: 30000 }), [7000, 5500]);
  assert.deepEqual(prices({ items, subtotal: 30000, total: 30000, cash: 0, change: 0 }), [3500, 5500]);
});

test('baris diskon dari AI tidak menjadi barang', () => {
  const items = [...base.items, { name: 'DISC ITEM', qty: 1, price: -1000 }, { name: 'Voucher', qty: 1, price: '(500)' }];
  const old = readAiReceipt({ ...base, items, discount: 1500, total: 11000, cash: 0, change: 0 }, now)!;
  assert.deepEqual([old.items.map((i) => i.price), old.discount, old.total, old.confidence], [[7000, 5500], 1500, 11000, 'tinggi']);
  const discounts = [{ name: 'DISC ITEM', amount: 1000 }, { name: 'Voucher', amount: '-500' }, null, { amount: 'x' }];
  const next = readAiReceipt({ ...base, discounts, total: 11000, cash: 0, change: 0 }, now)!;
  assert.deepEqual([next.items.length, next.discount, next.total, next.title], [2, 1500, 11000, 'Indomie Goreng & Teh Botol']);
  // "-" di belakang koma adalah cara menulis harga, bukan minus
  assert.deepEqual(readAiReceipt({ ...base, items: [{ name: 'Teh', qty: 1, price: 'Rp12.500,-' }] }, now)!.items.map((i) => i.price), [12500]);
});

test('belanja di minimarket tetap Belanja Harian walau isinya makanan', () => {
  const of = (merchant: string, category: string) => readAiReceipt({ ...base, merchant, category }, now)!.category;
  for (const shop of ['INDOMARET POINT TEBET', 'LAWSON', 'SUPER INDO PANCORAN', 'Alfamidi Super', 'ALL FRESH', 'FAMILYMART SCBD', 'Circle-K']) {
    assert.equal(of(shop, 'Makanan & Minuman'), 'Belanja Harian', shop);
    assert.equal(of(shop, 'Lainnya'), 'Belanja Harian', shop);
  }
  // Token listrik yang dibayar di minimarket tetap tagihan, dan rumah makan tetap makanan
  assert.equal(of('INDOMARET KEMANG', 'Tagihan & Utilitas'), 'Tagihan & Utilitas');
  assert.equal(of('KOPI KENANGAN', 'Makanan & Minuman'), 'Makanan & Minuman');
  assert.equal(of('RM SEDERHANA', 'Makanan & Minuman'), 'Makanan & Minuman');
  assert.equal(of('RM SEDERHANA', 'makanan & minuman '), 'Makanan & Minuman');
});
