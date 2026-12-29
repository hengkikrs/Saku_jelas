import test from 'node:test';
import assert from 'node:assert/strict';
import { amountsIn, findDate, findTime, labelOf, parseReceipt, type ReceiptLine } from './receipt-text';

/** Baris pertama dianggap paling besar, seperti nama toko di struk. */
const lines = (text: string, conf = 88): ReceiptLine[] =>
  text.trim().split('\n').map((t, i) => ({ text: t.trim(), conf, size: i ? 20 : 34 }));
const values = (text: string) => amountsIn(text).map((a) => a.value);

test('amountsIn membaca berbagai cara menulis Rupiah', () => {
  assert.deepEqual(values('TOTAL  Rp 95.460'), [95460]);
  assert.deepEqual(values('TOTAL 45,500'), [45500]);
  assert.deepEqual(values('Total: Rp58000.00'), [58000]);
  assert.deepEqual(values('Total 1.250.000,00'), [1250000]);
  assert.deepEqual(values('TOTAL  16, 500'), [16500]);
  assert.deepEqual(values('Total  25 000'), [25000]);
  assert.deepEqual(values('TOTAL 4S,5OO'), [45500]);
});

test('amountsIn tidak menganggap tanggal, jam, persen, dan jumlah barang sebagai uang', () => {
  assert.deepEqual(values('20/12/2026 14:25'), []);
  assert.deepEqual(values('DISC -40.000%'), []);
  assert.deepEqual(values('CHAM KKOT SAL  2  620 000'), [620000]);
  assert.deepEqual(values('PPN 11%  9.460'), [9460]);
});

test('labelOf mengenali label walau ada huruf yang salah baca', () => {
  assert.equal(labelOf('T0TAL 45,500'), 'total');
  assert.equal(labelOf('Totsl 207,500'), 'total');
  assert.equal(labelOf('T O T A L 174.983'), 'total');
  assert.equal(labelOf('SURTOTAL 233,090'), 'subtotal');
  assert.equal(labelOf('Sub Total 55,908'), 'subtotal');
  assert.equal(labelOf('Kenbali 27.000'), 'change');
  assert.equal(labelOf('Total Item 7'), 'count');
  assert.equal(labelOf('P.Rest 10 % 5,592'), 'tax');
  assert.equal(labelOf('Es Kopi Susu 25.000'), null);
});

test('findDate dan findTime mengenali format struk Indonesia', () => {
  const today = '2026-12-29';
  assert.equal(findDate('Tgl: 20/12/2026 14:25', today), '2026-12-20');
  assert.equal(findDate('29.12.26-14:30', today), '2026-12-29');
  assert.equal(findDate('2026-12-05 08:11', today), '2026-12-05');
  assert.equal(findDate('30 Oktober 2026', today), '2026-10-30');
  assert.equal(findDate('17 Agu 2026', today), '2026-08-17');
  assert.equal(findDate('31/02/2026', today), null);
  assert.equal(findDate('20/12/2027', today), null, 'tanggal yang belum terjadi pasti salah baca');
  assert.equal(findTime('29.12.26-14.30'), '14:30');
  assert.equal(findTime('Jam 9:05:11'), '09:05');
  assert.equal(findTime('45.500'), null);
});

test('struk kafe dibaca lengkap', () => {
  const r = parseReceipt([lines(`
    KOPI NUSANTARA KEMANG
    J1. Kemang Raya No. 42
    Jakarta Selatan
    Tgl: 20/12/2026 14:25
    2x Es Kopi Susu Gula Aren  50.000
    1x Croissant Butter  28.000
    1x Air Mineral 600m]  8.000
    Subtotal  86.000
    PPN 11%  9.460
    TOTAL  Rp 95.460
    Bayar: QRIS BCA`)]);
  assert.equal(r.merchant, 'Kopi Nusantara Kemang');
  assert.equal(r.location, 'Jl. Kemang Raya No. 42, Jakarta Selatan');
  assert.equal(r.district, 'Jakarta Selatan');
  assert.equal(r.date, '2026-12-20');
  assert.equal(r.time, '14:25');
  assert.equal(r.total, 95460);
  assert.equal(r.tax, 9460);
  assert.equal(r.paymentMethod, 'QRIS');
  assert.equal(r.category, 'Makanan & Minuman');
  assert.deepEqual(r.items, [
    { name: 'Es Kopi Susu Gula Aren', qty: 2, price: 50000 },
    { name: 'Croissant Butter', qty: 1, price: 28000 },
    { name: 'Air Mineral 600ml', qty: 1, price: 8000 },
  ]);
  assert.equal(r.confidence, 'tinggi');
  assert.deepEqual(r.missing, []);
});

test('struk minimarket: total bukan uang tunai dan bukan kembalian', () => {
  const r = parseReceipt([lines(`
    INDOMARET
    PT INDOMARCO PRISMATAMA
    JL. ANGGREK NO 7 BEKASI
    18.12.26-19:10
    INDOMIE GORENG  5  3,100  15,500
    SUSU UHT 1L  1  19,900  19,900
    HARGA JUAL :  35,400
    TOTAL :  35,400
    TUNAI :  50,000
    KEMBALI :  14,600`)]);
  assert.equal(r.merchant, 'Indomaret');
  assert.equal(r.total, 35400);
  assert.equal(r.category, 'Belanja Harian');
  assert.equal(r.paymentMethod, 'Tunai');
  assert.deepEqual(r.items.map((i) => [i.qty, i.price]), [[5, 15500], [1, 19900]]);
});

test('total yang salah baca dibetulkan oleh subtotal, pajak, tunai, dan kembalian', () => {
  const r = parseReceipt([lines(`
    WARUNG BENTO
    Chokocha Flt  27,272
    Bento Ayam  28,636
    Sub Total  55,908
    P.Rest 10 %  5,592
    Total  61,300
    Cash  70,000
    Kembali  8,500`)]);
  assert.equal(r.total, 61500);
});

test('diskon dan grand total', () => {
  const r = parseReceipt([lines(`
    TOKO SERBA ADA
    Beras Pandan Wangi 5kg  78.000
    Minyak Goreng 2L  38.500
    TOTAL  116.500
    Diskon Member  -6.500
    GRAND TOTAL  110.000
    Metode: Kartu Debit`)]);
  assert.equal(r.total, 110000);
  assert.equal(r.discount, 6500);
  assert.equal(r.paymentMethod, 'Kartu Debit');
});

test('SPBU dan bukti transfer', () => {
  const fuel = parseReceipt([lines(`
    PERTAMINA 34.12345
    JL. SUDIRMAN JAKARTA PUSAT
    27/12/2026 07:41
    Pertalite
    Volume : 10,000 L
    Total Harga : Rp 100.000
    CASH  100.000`)]);
  assert.equal(fuel.total, 100000);
  assert.equal(fuel.category, 'Transportasi');
  assert.deepEqual(fuel.items, []);
  const transfer = parseReceipt([lines(`
    Transfer Berhasil
    28 Des 2026 20:15
    Penerima
    SITI AMINAH
    Nominal  Rp350.000
    Biaya Admin  Rp2.500
    Total  Rp352.500`)]);
  assert.equal(transfer.merchant, 'Siti Aminah');
  assert.equal(transfer.total, 352500);
  assert.equal(transfer.paymentMethod, 'Transfer Bank');
});

test('isian yang tidak terbaca dilaporkan, bukan dikarang', () => {
  const r = parseReceipt([lines('~~ ee\n— a', 12)]);
  assert.equal(r.total, 0);
  assert.equal(r.merchant, '');
  assert.deepEqual(r.missing, ['total', 'merchant', 'date']);
  assert.equal(r.confidence, 'rendah');
  assert.equal(parseReceipt([[]]).total, 0);
});

test('lintasan kedua melengkapi yang pertama', () => {
  const r = parseReceipt([
    lines('KAYA BAKERY\nroti bakar  10.000', 70),
    lines('KAYA BAKERY\n18/12/2026\nroti bakar  10.000\nroti kaya  15.000\nTOTAL  25.000\nCASH  100.000\nCHANGE  75.000', 70),
  ]);
  assert.equal(r.total, 25000);
  assert.equal(r.date, '2026-12-18');
  assert.equal(r.items.length, 2);
  assert.equal(r.sure, true);
});

test('"Tuna" bukan "Tunai", dan titik setelah Rp tidak mengacaukan angka', () => {
  assert.equal(labelOf('1 HOT TUNA  67,000'), null);
  assert.equal(labelOf('TUNAI  70,000'), 'cash');
  assert.deepEqual(values('Total, Rp.118.000'), [118000]);
  assert.deepEqual(values('Total: Rp165000.0'), [165000]);
});

test('total yang angkanya rusak dicocokkan dengan hitungan', () => {
  const r = parseReceipt([lines(`
    TOKO ROTI
    2 TWIST DONUT  18,000
    1 BANANA DONUT  11,000
    1 CREAM BREAD  13,000
    1 SAUSAGE ROLL  12,000
    TOTAL  5¢,000
    CASH  104,000`)]);
  assert.equal(r.total, 54000);
});
