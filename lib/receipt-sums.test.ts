import test from 'node:test';
import assert from 'node:assert/strict';
import { isDiscountName, itemsTotal, readItems, settleReceipt, writeItems, type ReceiptSums } from './receipt-sums';

const item = (name: string, price: number, qty = 1) => ({ name, qty, price });
const settle = (patch: Partial<ReceiptSums>) => {
  const r = settleReceipt({ lines: [], discounts: [], discount: 0, tax: 0, service: 0, subtotal: 0, total: 0, cash: 0, change: 0, ...patch });
  return { ...r, items: r.items.map((i) => i.price) };
};

test('nama baris yang hanya menyebut potongan', () => {
  for (const name of ['Disc Item', 'DISKON 10%', 'Potongan Harga', 'Voucher Ongkir', 'PROMO BELI 2 GRATIS 1', 'Hemat', 'Cashback Poin', 'Disc. Member 5%'])
    assert.equal(isDiscountName(name), true, name);
  for (const name of ['Paket Promo Hemat Ayam', 'Voucher Google Play', 'Discman Sony', 'Potong Rambut', 'Free Range Egg', 'Compact Disc Peterpan', 'Teh Botol'])
    assert.equal(isDiscountName(name), false, name);
});

test('potongan bertanda minus keluar dari daftar barang', () => {
  const lines = [item('Es Kopi Susu', 44000, 2), item('Disc Item', -4400), item('Croissant', 32000), item('Matcha', 29000), item('Disc Item', -2900)];
  const right = { items: [44000, 32000, 29000], discount: 7300, tax: 9770, total: 107470, confidence: 'tinggi' };
  assert.deepEqual(settle({ lines, discount: 7300, tax: 9770, subtotal: 97700, total: 107470 }), right);
  // Potongan yang sama tidak dihitung dua kali, dan tetap terhitung bila AI lupa menjumlahkannya
  assert.deepEqual(settle({ lines, discount: 0, tax: 9770, subtotal: 97700, total: 107470 }), right);
  assert.deepEqual(settle({ lines, discounts: [{ name: 'Disc Item', amount: 4400 }, { name: 'Disc Item', amount: 2900 }], tax: 9770, total: 107470 }), right);
});

test('potongan tanpa tanda minus dikenali dari nama dan hitungannya', () => {
  const lines = [item('Ayam Potong 1Kg', 42000), item('Potongan Harga', 6000), item('Telur', 58000, 2), item('Gula', 17500), item('Potongan Harga', 2500)];
  assert.deepEqual(settle({ lines, subtotal: 117500, total: 109000, cash: 150000, change: 41000 }), {
    items: [42000, 58000, 17500], discount: 8500, tax: 0, total: 109000, confidence: 'tinggi',
  });
  // Barang bernama promo tetap barang bila hitungannya berkata begitu
  assert.deepEqual(settle({ lines: [item('Voucher Hemat', 25000), item('Es Teh', 5000)], total: 30000 }).items, [25000, 5000]);
  assert.deepEqual(settle({ lines: [item('Paket Promo Hemat 1', 38000, 2), item('Es Teh', 10000), item('Voucher', -3000)], total: 45000 }), {
    items: [38000, 10000], discount: 3000, tax: 0, total: 45000, confidence: 'tinggi',
  });
  // Nama barang memuat kata diskon, tetapi hitungannya membuktikan itu potongan
  assert.deepEqual(settle({ lines: [item('Susu UHT', 20000), item('Disc Susu UHT', 2000)], total: 18000 }), {
    items: [20000], discount: 2000, tax: 0, total: 18000, confidence: 'tinggi',
  });
});

test('ringkasan "anda hemat" tidak mengurangi dua kali', () => {
  const lines = [item('Beras', 74500), item('Minyak', 71000, 2), item('Sabun', 24900)];
  const discounts = [{ name: 'DISKON', amount: 8000 }, { name: 'HEMAT', amount: 4900 }, { name: 'ANDA HEMAT', amount: 12900 }];
  assert.equal(settle({ lines, discounts, total: 157500 }).discount, 12900);
  assert.equal(settle({ lines, discounts: discounts.slice(0, 2), discount: 12900, total: 157500 }).discount, 12900);
  // Harga barangnya sudah dipotong: ringkasannya hanya keterangan
  assert.deepEqual(settle({ lines, discounts: [discounts[2]], total: 170400 }), {
    items: [74500, 71000, 24900], discount: 0, tax: 0, total: 170400, confidence: 'tinggi',
  });
  // Daftarnya tidak pas dengan total, jadi ringkasannya tetap tidak ikut dijumlahkan
  assert.equal(settle({ lines: lines.slice(0, 2), discounts, total: 157500 }).discount, 12900);
});

test('total sebelum potongan dibetulkan oleh uang tunai dan kembalian', () => {
  const lines = [item('Ayam', 42000), item('Telur', 58000), item('Gula', 17500)];
  const discounts = [{ name: 'Potongan', amount: 8500 }];
  assert.deepEqual(settle({ lines, discounts, total: 117500, cash: 150000, change: 41000 }), {
    items: [42000, 58000, 17500], discount: 8500, tax: 0, total: 109000, confidence: 'tinggi',
  });
  // Tanpa bukti lain totalnya dibiarkan, tetapi pengguna diminta memeriksa
  assert.deepEqual([settle({ lines, discounts, total: 117500 }).total, settle({ lines, discounts, total: 117500 }).confidence], [117500, 'sedang']);
});

test('pajak yang sudah termasuk harga dan pembulatan kasir', () => {
  const lines = [item('Susu', 39800), item('Roti', 16500), item('Kopi', 14700), item('Tisu', 18000)];
  assert.deepEqual(settle({ lines, discounts: [{ name: 'VOUCHER', amount: 15000 }], tax: 7333, subtotal: 89000, total: 74000, cash: 100000, change: 26000 }), {
    items: [39800, 16500, 14700, 18000], discount: 15000, tax: 0, total: 74000, confidence: 'tinggi',
  });
  const rounded = settle({ lines: [item('Mie', 31000), item('Yogurt', 25500), item('Deterjen', 22900)], discounts: [{ name: 'PROMO', amount: 8500 }, { name: 'DISKON MEMBER 5%', amount: 3545 }], total: 67300 });
  assert.deepEqual([rounded.discount, rounded.total, rounded.confidence], [12045, 67300, 'sedang']);
});

test('rincian bolak-balik lewat satu teks', () => {
  const list = { items: [item('Kopi Susu (L), Gula Aren', 50000, 2), item('Croissant', 28000)], discount: 5000, tax: 7300 };
  assert.equal(writeItems(list), '2x Kopi Susu (L), Gula Aren (50.000), 1x Croissant (28.000), Diskon (-5.000), Pajak dan layanan (7.300)');
  assert.deepEqual(readItems(writeItems(list)), list);
  assert.equal(itemsTotal(list), 80300);
  assert.deepEqual(readItems('Beras 5kg (78.000), Minyak 2L (38.500), Diskon (-5.000)'), {
    items: [item('Beras 5kg', 78000), item('Minyak 2L', 38500)], discount: 5000, tax: 0,
  });
  assert.deepEqual(readItems('2x Es Kopi (50.000), PPN 11% (9.460)'), { items: [item('Es Kopi', 50000, 2)], discount: 0, tax: 9460 });
  assert.deepEqual(readItems(''), { items: [], discount: 0, tax: 0 });
  // Barang gratis tetap tercatat, baris yang belum diisi tidak
  assert.equal(writeItems({ items: [item('Kantong plastik', 0), item('', 0), { name: 'Roti', qty: 0, price: 9000 }], discount: 0, tax: 0 }), '1x Kantong plastik (0), 1x Roti (9.000)');
  for (const text of ['dua kopi', '1x Beras (78.000), 1x Miny', '1x Beras (78.000), sisanya lupa']) assert.equal(readItems(text), null, text);
});

test('daftar panjang diringkas tanpa mengubah jumlahnya', () => {
  const items = Array.from({ length: 60 }, (_, i) => item(`Barang nomor ${i} yang namanya panjang`, 1000 + i));
  const text = writeItems({ items, discount: 500, tax: 0 });
  assert.ok(text.length <= 600 && text.length > 400, String(text.length));
  const back = readItems(text)!;
  assert.equal(itemsTotal(back), itemsTotal({ items, discount: 500, tax: 0 }));
  assert.match(back.items.at(-1)!.name, /^\d+ barang lainnya$/);
});
