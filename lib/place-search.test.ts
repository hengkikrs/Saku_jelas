import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cellsNear, googleMapsSearch, placeFromAddress, placeLabel, rankPlaces, shardsFor, suggestPlaces, wordsOf } from './place-search';

const jakarta = { lat: -6.2, lng: 106.82 };
const bandung = { lat: -6.915, lng: 107.61 };

// Daftar yang sebenarnya, supaya berkas dan pembacanya selalu cocok
const asked: string[] = [];
globalThis.fetch = (async (url: string) => {
  asked.push(url);
  return new Response(readFileSync(`public${url}`));
}) as unknown as typeof fetch;
const names = async (text: string, near = jakarta) => (await suggestPlaces(text, near)).map((p) => `${p.name} | ${p.area}`);

test('kata dan potongan', () => {
  assert.deepEqual(wordsOf('Café Bu Sri, No.12'), ['cafe', 'bu', 'sri', 'no', '12']);
  assert.deepEqual(shardsFor(['00', 'bakar', 'mall', 'mam', 'my'], 'monas'), [3]);
  assert.deepEqual(shardsFor(['00', 'bakar', 'mall', 'mam', 'my'], 'ma'), [1, 2, 3]);
  assert.deepEqual(shardsFor(['00', 'bakar'], '0'), [0]);
});

test('mengetik monas menyarankan Monas di Jakarta Pusat', async () => {
  for (const text of ['monas', 'Monas ', 'MONAS', 'mona']) {
    const [first] = await suggestPlaces(text, jakarta);
    assert.deepEqual([first.name, first.region], ['Monas', 'Jakarta Pusat'], text);
    assert.ok(Math.abs(first.point.lat + 6.1754) < 0.01 && Math.abs(first.point.lng - 106.8272) < 0.01);
  }
  // Tetap ditemukan walau pengguna sedang di kota lain
  assert.ok((await names('monas', bandung)).some((n) => n === 'Monas | Gambir, Jakarta Pusat'));
  assert.equal((await names('monumen nasional'))[0], 'Monumen Nasional | Gambir, Jakarta Pusat');
});

test('nama toko ditambah daerahnya, dan yang dekat didahulukan', async () => {
  assert.match((await names('kopi kenangan'))[0], /^Kopi Kenangan.*Jakarta/);
  assert.match((await names('kopi kenangan', bandung))[0], /^Kopi Kenangan.*Bandung/);
  assert.ok((await names('indomaret kemang')).every((n) => /indomaret/i.test(n) && /kemang/i.test(n)));
  assert.ok((await names('indomaret kemang')).length > 0);
  assert.equal((await names('tunjungan plaza'))[0], 'Tunjungan Plaza | Tegalsari, Surabaya');
  assert.equal((await names('tebet'))[0], 'Tebet | Tebet, Jakarta Selatan');
});

test('yang terlalu pendek atau tidak ada', async () => {
  const before = asked.length;
  assert.deepEqual(await names('mo'), []);
  assert.deepEqual(await names('  '), []);
  assert.equal(asked.length, before);
  assert.deepEqual(await names('zzqqxx'), []);
});

test('satu kata hanya mengunduh sedikit berkas, dan sekali saja', async () => {
  await names('malioboro');
  const before = asked.length;
  await names('malioboro');
  assert.equal(asked.length, before);
  assert.ok(asked.every((url) => /^\/tempat\/v2\/(indeks\.json|(wilayah|\d+)\.gz)$/.test(url)));
});

test('tempat yang pernah dicatat muncul lebih dulu', async () => {
  const own = [{ name: 'Monas Bu Sri', area: 'Tebet, Jakarta Selatan', region: 'Jakarta Selatan', point: jakarta }];
  const [first] = await suggestPlaces('monas bu', jakarta, own);
  assert.deepEqual([first.name, first.own], ['Monas Bu Sri', true]);
});

test('nama yang sama di tempat yang sama hanya sekali', () => {
  const row = (name: string, lat: number) => ({ name, area: 'Gambir, Jakarta Pusat', region: 'Jakarta Pusat', point: { lat, lng: 106.8 }, weight: 5 });
  assert.equal(rankPlaces([row('Monas', -6.17), row('MONAS', -6.171), row('Monas Barat', -6.17)], 'monas', jakarta).length, 2);
});

test('tulisan lokasi tidak mengulang nama daerah', () => {
  const at = { region: '', point: jakarta };
  assert.equal(placeLabel({ name: 'Monas', area: 'Gambir, Jakarta Pusat', ...at }), 'Monas, Gambir, Jakarta Pusat');
  assert.equal(placeLabel({ name: 'Tebet', area: 'Tebet, Jakarta Selatan', ...at }), 'Tebet, Jakarta Selatan');
});

test('tempat kecil sehari-hari ikut terdaftar', async () => {
  const has = async (text: string, near: typeof jakarta, name: RegExp) =>
    assert.ok((await names(text, near)).some((n) => name.test(n)), `${text}: ${await names(text, near)}`);
  await has('gultik blok m', jakarta, /^Gultik Blok M \| Kebayoran Baru/);
  await has('toko kopi tuku', jakarta, /^Toko Kopi Tuku \| .*Jakarta/);
  await has('batagor kingsley', bandung, /^Batagor Kingsley \| .*Bandung/);
  await has('cuanki serayu', bandung, /Serayu.* \| .*Bandung/);
  await has('sate klathak pak pong', jakarta, /Pak Pong \| Pleret, Bantul/);
  // Kata yang ditulis sambung, dan satu kata yang meleset
  assert.ok((await names('superindo')).filter((n) => /^Super ?indo.*Jakarta/i.test(n)).length >= 4);
  await has('superindo pancoran', jakarta, /^Super Indo.*Pancoran, Jakarta Selatan/);
  await has('sambal bu rudy', { lat: -7.265, lng: 112.745 }, /Bu Rudy.* \| .*Surabaya/);
});

test('nama yang dipakai ribuan tempat dicari di sekitar pengguna, atau di wilayah yang disebut', async () => {
  for (const [near, area] of [[jakarta, /Jakarta/], [bandung, /Bandung/]] as const) {
    const found = await suggestPlaces('indomaret', near);
    assert.equal(found.length, 6);
    assert.ok(found.every((p) => /indomaret/i.test(p.name)) && found.filter((p) => area.test(p.region)).length >= 4, JSON.stringify(found));
  }
  // Belum selesai diketik
  assert.ok((await names('indomar', bandung)).some((n) => /^Indomaret.*Bandung/.test(n)));
  assert.ok((await names('indomaret tebet', bandung)).every((n) => /tebet/i.test(n)));
  assert.ok((await names('indomaret depok sleman')).some((n) => /Depok, Sleman$/.test(n)));
  // Yang paling dikenal tetap ditemukan dari kota lain
  assert.ok((await names('universitas indonesia', { lat: -7.265, lng: 112.745 })).some((n) => /^Universitas Indonesia.*Depok/.test(n)));
});

test('sekali mengetik hanya mengunduh sedikit', async () => {
  for (const text of ['kopi', 'warung bu sri', 'toko sumber rejeki jaya', 'indomaret bandung', 'bank bca']) {
    const before = asked.length;
    await names(text, { lat: -7.8, lng: 110.36 });
    assert.ok(asked.length - before <= 9, `${text}: ${asked.length - before} berkas`);
  }
});

test('memilih bagian peta terdekat', () => {
  const cells = [[-640, 10670, -620, 10690, 1], [-700, 10750, -680, 10770, 2], [-810, 11520, -800, 11530, 3]] as [number, number, number, number, number][];
  assert.deepEqual(cellsNear(cells, jakarta, 1), [1]);
  assert.deepEqual(cellsNear(cells, bandung, 2), [2, 1]);
});

test('alamat dari tautan Google Maps dicocokkan dengan daftar', async () => {
  const hit = await placeFromAddress('Toko Kopi Tuku, Jl. Cipete Raya No.7, Cipete Sel., Kec. Cilandak, Kota Jakarta Selatan, DKI Jakarta 12410', bandung);
  assert.ok(!hit || /Cilandak/.test(hit.area));
  const oen = await placeFromAddress('Toko Oen, Jl. Pemuda No.52, Bangunharjo, Kec. Semarang Tengah, Kota Semarang, Jawa Tengah 50138', jakarta);
  assert.equal(oen?.area, 'Semarang Tengah, Semarang');
  // Nama yang sama di kota lain tidak dianggap tempat itu
  assert.equal(await placeFromAddress('Toko Oen, Jl. Entah, Kec. Cilacap Utara, Kabupaten Cilacap', jakarta), null);
});

test('pencarian Google Maps', () => {
  assert.equal(googleMapsSearch(' bakso pak nan & es '), 'https://www.google.com/maps/search/?api=1&query=bakso+pak+nan+%26+es');
});
