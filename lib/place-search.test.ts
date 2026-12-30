import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placeLabel, rankPlaces, shardsFor, suggestPlaces, wordsOf } from './place-search';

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
  assert.ok(asked.every((url) => /^\/tempat\/v1\/(indeks|\d+)\.json$/.test(url)));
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
