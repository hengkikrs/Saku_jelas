import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMapPlaces,
  computeMapZones,
  decodeLocation,
  decodeNotes,
  districtFromAddress,
  districtOfRegion,
  encodeLocation,
  encodeNotes,
  labelFromAddress,
  listRegions,
  regionFromAddress,
  regionOf,
  resolvePoint,
} from './geo';
import {
  computeFlowWeeks,
  computeMoneyFlow,
  computeMonthCalendar,
  computeNetWorthAt,
  computeNetWorthSeries,
  shiftMonth,
  withNewValue,
} from './insights';
import { BLUEPRINT_LIMITS, type TransactionItem, type WealthData } from './types';

let n = 0;
const tx = (over: Partial<TransactionItem>): TransactionItem => ({
  id: `t${++n}`,
  ownerId: 'u',
  title: 'x',
  merchant: 'Toko',
  type: 'expense',
  amount: 1000,
  category: 'Makanan & Minuman',
  paymentMethod: 'QRIS',
  location: '',
  district: 'Lainnya',
  date: '2026-12-10',
  time: '10:00',
  notes: '',
  receiptSource: 'manual',
  itemsSummary: '',
  ...over,
});

test('titik GPS bertahan bolak-balik di kolom lokasi dan tidak melewati batas panjang', () => {
  const raw = encodeLocation('Warung Bu Tini, Kemang', -6.262219, 106.815861);
  assert.equal(raw, 'Warung Bu Tini, Kemang [gps:-6.26222,106.81586]');
  assert.deepEqual(decodeLocation(raw), { location: 'Warung Bu Tini, Kemang', lat: -6.26222, lng: 106.81586 });
  const long = encodeLocation('a'.repeat(300), -6.2, 106.8);
  assert.ok(long.length <= BLUEPRINT_LIMITS.locationMax);
  assert.equal(decodeLocation(long).lat, -6.2);
  assert.deepEqual(decodeLocation('Kemang'), { location: 'Kemang' });
  assert.equal(encodeLocation('', -6.2, 106.8), '[gps:-6.20000,106.80000]');
  assert.deepEqual(decodeLocation('[gps:-6.20000,106.80000]'), { location: '', lat: -6.2, lng: 106.8 });
});

test('alamat panjang tetap utuh walau tidak muat di kolom lokasi', () => {
  const address = 'Warung Kopi Klotok Pakem, Jalan Kaliurang KM 16, Area Sawah, Pakembinangun, Kecamatan Pakem, Kabupaten Sleman, Daerah Istimewa Yogyakarta';
  const column = encodeLocation(address, -7.70001, 110.40002, 'Sleman', 'amf3k2x9ab');
  const cut = decodeLocation(column).location;
  assert.ok(column.length <= BLUEPRINT_LIMITS.locationMax && cut.length < address.length);
  const notes = encodeNotes('Bareng Budi', address, column);
  assert.ok(notes.length <= BLUEPRINT_LIMITS.notesMax);
  assert.deepEqual(decodeNotes(notes, cut), { notes: 'Bareng Budi', location: address });
  assert.deepEqual(decodeNotes(encodeNotes('', address, column), cut), { notes: '', location: address });
  // Yang muat tidak menitipkan apa pun, dan catatan yang sudah penuh tidak dipotong
  assert.equal(encodeNotes('Bareng Budi', 'Kemang', encodeLocation('Kemang', -6.2, 106.8)), 'Bareng Budi');
  assert.equal(encodeNotes('n'.repeat(480), address, column), 'n'.repeat(480));
  // Alamatnya diganti atau dikosongkan lewat versi lama aplikasi
  assert.deepEqual(decodeNotes(notes, 'Kemang'), { notes: 'Bareng Budi', location: 'Kemang' });
  assert.deepEqual(decodeNotes(notes, ''), { notes: 'Bareng Budi', location: '' });
  assert.deepEqual(decodeNotes('Bareng Budi', 'Kemang'), { notes: 'Bareng Budi', location: 'Kemang' });
});

test('titik peta: GPS lebih dulu, lalu alamat dikenal, lalu tengah wilayah; daring tidak dipetakan', () => {
  assert.deepEqual(resolvePoint(tx({ lat: -7.8, lng: 110.37 })), { lat: -7.8, lng: 110.37, approx: false });
  assert.equal(resolvePoint(tx({ location: 'Jl. Braga, Bandung', district: 'Bandung' }))?.approx, false);
  assert.equal(resolvePoint(tx({ location: 'entah', district: 'Bandung' }))?.approx, true);
  assert.equal(resolvePoint(tx({ district: 'Online & Digital' })), null);
  assert.equal(resolvePoint(tx({ district: 'Lainnya' })), null);
});

test('zona menggabungkan tempat berdekatan dan memisahkan kota lain', () => {
  const { places, unmapped } = computeMapPlaces([
    tx({ merchant: 'A', lat: -6.262, lng: 106.815, amount: 300 }),
    tx({ merchant: 'A', lat: -6.2621, lng: 106.8151, amount: 100 }),
    tx({ merchant: 'B', lat: -6.265, lng: 106.818, amount: 200 }),
    tx({ merchant: 'C', lat: -7.28, lng: 112.75, amount: 400 }),
    tx({ merchant: 'D', district: 'Online & Digital', amount: 999 }),
    tx({ merchant: 'Gaji', type: 'income', lat: -6.2, lng: 106.8, amount: 9999 }),
  ]);
  assert.equal(places.length, 4);
  assert.equal(unmapped.length, 1);
  assert.deepEqual(places.filter((p) => p.type === 'income').map((p) => p.merchant), ['Gaji']);
  const zones = computeMapZones(places.filter((p) => p.type === 'expense'));
  assert.deepEqual(zones.map((z) => [z.amount, z.count, z.share]), [[600, 3, 60], [400, 1, 40]]);
});

test('wilayah dari alamat hanya melihat nama kota', () => {
  assert.equal(districtFromAddress({ city: 'Jakarta Selatan' }), 'Jakarta Selatan');
  assert.equal(districtFromAddress({ road: 'Jalan Riau', city: 'Pekanbaru', state: 'Riau' }), 'Lainnya');
  assert.equal(districtFromAddress({ county: 'Kabupaten Bandung Barat' }), 'Bandung');
});

test('wilayah mengikuti lokasi yang diisi', () => {
  const jakarta = { road: 'Jalan Setiabudi', village: 'Setiabudi', city_district: 'Jakarta Selatan', city: 'Daerah Khusus Ibukota Jakarta' };
  assert.equal(regionFromAddress(jakarta), 'Jakarta Selatan');
  assert.equal(labelFromAddress(jakarta), 'Jalan Setiabudi, Setiabudi, Jakarta Selatan');
  assert.equal(regionFromAddress({ city: 'Kota Bandung' }), 'Bandung');
  assert.equal(regionFromAddress({ municipality: 'Depok', county: 'Sleman', state: 'DIY' }), 'Sleman');
  assert.equal(regionFromAddress({ town: 'Denpasar Barat', city: 'Denpasar' }), 'Denpasar');
  assert.equal(regionOf(tx({ district: 'Lainnya', region: 'Sleman' })), 'Sleman');
  assert.equal(regionOf(tx({ district: 'Bekasi & Depok', location: 'Jl. Margonda, Depok' })), 'Depok');
  assert.equal(regionOf(tx({ district: 'Lainnya', location: 'Jl. Tugu, Kota Malang' })), 'Malang');
  assert.equal(regionOf(tx({ district: 'Lainnya' })), 'Tanpa wilayah');
  assert.equal(regionOf(tx({ district: 'Online & Digital', region: 'Bandung' })), 'Online & Digital');
  assert.equal(districtOfRegion('Bandung'), 'Bandung');
  assert.equal(districtOfRegion('Sleman'), 'Lainnya');
  assert.deepEqual(
    listRegions([tx({}), tx({ region: 'Sleman' }), tx({ district: 'Bandung' }), tx({ district: 'Bandung' })]),
    ['Bandung', 'Sleman', 'Tanpa wilayah', 'Online & Digital']
  );
});

test('wilayah ikut tersimpan di kolom lokasi bersama titik GPS', () => {
  const raw = encodeLocation('Kopi Klotok', -7.70001, 110.40002, 'Sleman');
  assert.equal(raw, 'Kopi Klotok [wil:Sleman] [gps:-7.70001,110.40002]');
  assert.deepEqual(decodeLocation(raw), { location: 'Kopi Klotok', region: 'Sleman', lat: -7.70001, lng: 110.40002 });
  assert.deepEqual(decodeLocation(encodeLocation('', undefined, undefined, 'Sleman')), { location: '', region: 'Sleman' });
  assert.ok(encodeLocation('a'.repeat(300), -7.7, 110.4, 'b'.repeat(80)).length <= BLUEPRINT_LIMITS.locationMax);
});

test('kalender mingguan mulai Senin, menamai bulan, dan memisahkan masuk dari keluar', () => {
  const weeks = computeFlowWeeks(
    [
      tx({ date: '2026-12-29', amount: 50 }),
      tx({ date: '2026-12-29', amount: 900, type: 'income' }),
      tx({ date: '2026-12-31', amount: 999 }),
      tx({ date: '2026-09-01', amount: 999 }),
    ],
    12,
    '2026-12-29' // Selasa
  );
  assert.equal(weeks.length, 12);
  assert.equal(weeks[11].start, '2026-12-28');
  assert.deepEqual(weeks[11].days.map((d) => d?.day ?? null), [28, 29, null, null, null, null, null]);
  const today = weeks[11].days[1]!;
  assert.deepEqual([today.income, today.expense, today.count, today.incomeLevel, today.expenseLevel], [900, 50, 2, 4, 4]);
  assert.deepEqual(weeks.map((w) => w.month).filter(Boolean), ['Okt 2026', 'Nov 2026', 'Des 2026']);
});

test('kalender: hari pertama, total bulan, dan bulan lain tidak ikut', () => {
  const cal = computeMonthCalendar(
    [
      tx({ date: '2026-12-01', amount: 50 }),
      tx({ date: '2026-12-31', amount: 70, type: 'income', category: 'Gaji & Usaha' }),
      tx({ date: '2026-11-30', amount: 999 }),
    ],
    '2026-12',
    '2026-12-31'
  );
  assert.equal(cal.leading, 1); // 1 Desember 2026 hari Selasa
  assert.equal(cal.days.length, 31);
  assert.deepEqual([cal.income, cal.expense, cal.maxIncome, cal.maxExpense], [70, 50, 70, 50]);
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
});

test('sankey seimbang saat surplus maupun defisit', () => {
  const check = (list: TransactionItem[], extra: string) => {
    const flow = computeMoneyFlow(list, 800, 4);
    const side = (kinds: string[]) => flow.nodes.filter((x) => kinds.includes(x.kind)).reduce((s, x) => s + x.value, 0);
    assert.equal(side(['income', 'reserve']), flow.total);
    assert.equal(side(['expense', 'saved']), flow.total);
    assert.ok(flow.nodes.some((x) => x.id === extra));
    for (const node of flow.nodes) assert.ok(node.y >= -0.01 && node.y + node.height <= flow.height + 0.01);
  };
  const spend = (['Makanan & Minuman', 'Hiburan', 'Kesehatan', 'Transportasi', 'Lainnya'] as const).map((category, i) =>
    tx({ category, amount: 100 * (i + 1) })
  );
  check([tx({ type: 'income', category: 'Gaji & Usaha', amount: 5000 }), ...spend], 'saved');
  check([tx({ type: 'income', category: 'Gaji & Usaha', amount: 500 }), ...spend], 'reserve');
  assert.equal(computeMoneyFlow([], 800).nodes.length, 0);
});

test('kekayaan bersih mengikuti transaksi dan riwayat nilai', () => {
  const wealth: WealthData = {
    accounts: [
      { id: 'utama', name: 'Cash', kind: 'cash', holder: '', number: '', opening: 300 },
      { id: 'bri', name: 'BRI', kind: 'bank', holder: '', number: '', opening: 700 },
    ],
    transfers: [{ id: 'f', from: 'bri', to: 'utama', amount: 200, date: '2026-12-01', time: '10:00', notes: '' }],
    items: [
      { id: 'a', name: 'Dana', kind: 'asset', values: [{ date: '2026-10-05', value: 500 }, { date: '2026-12-05', value: 800 }] },
      { id: 'd', name: 'Utang', kind: 'debt', values: [{ date: '2026-10-05', value: 300 }] },
    ],
  };
  const list = [
    tx({ date: '2026-11-02', type: 'income', category: 'Gaji & Usaha', amount: 2000 }),
    tx({ date: '2026-12-10', amount: 400 }),
  ];
  assert.deepEqual(computeNetWorthAt(list, wealth, '2026-12-29'), { cash: 2600, savings: 0, assets: 800, debts: 300, net: 3100 });
  const series = computeNetWorthSeries(list, wealth, 3, '2026-12-29');
  assert.deepEqual(series.map((p) => [p.month, p.net]), [['2026-10', 1200], ['2026-11', 3200], ['2026-12', 3100]]);
  const updated = withNewValue(withNewValue(wealth.items[1], 200, '2026-12-29'), 150, '2026-12-29');
  assert.deepEqual(updated.values.at(-1), { date: '2026-12-29', value: 150 });
  assert.equal(updated.values.length, 2);
});
