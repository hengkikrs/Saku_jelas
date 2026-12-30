import test from 'node:test';
import assert from 'node:assert/strict';
import { findMapsUrl, formatLatLng, isShortMapsLink, parseLatLng, readMapsUrl, searchSteps } from './maps-link';

const read = (url: string) => readMapsUrl(new URL(url));
const near = (at: { lat: number; lng: number } | null, lat: number, lng: number, label: string) =>
  assert.ok(at && Math.abs(at.lat - lat) < 1e-4 && Math.abs(at.lng - lng) < 1e-4, `${label} -> ${JSON.stringify(at)}`);

test('lat, long: cara tulis yang wajar', () => {
  for (const text of [
    '-6.91457, 107.609',
    '-6.91457,107.609',
    ' (-6.91457 107.609) ',
    '−6.91457, 107.609',
    '-6,91457, 107,60900',
    '-6,91457; 107,609',
    '107.609, -6.91457',
  ])
    near(parseLatLng(text), -6.91457, 107.609, text);
});

test('lat, long: derajat, menit, detik', () => {
  for (const text of [
    `6°54'52.5"S 107°36'32.4"E`,
    `6°54'52,5" LS, 107°36'32,4" BT`,
    '6.91458° S, 107.609° E',
    '-6.91458° 107.609°',
  ])
    near(parseLatLng(text), -6.91458, 107.609, text);
});

test('lat, long: yang bukan koordinat ditolak', () => {
  for (const text of ['', 'Bandung', '-6.9', '6.9, 200', '95, 107', '12.500', '1, 2, 3', 'Rp 12.500, 3', '-6.9,'])
    assert.equal(parseLatLng(text), null, text);
  assert.equal(formatLatLng({ lat: -6.9145701, lng: 107.609 }), '-6.91457, 107.60900');
});

test('tautan dari komputer: titik pinnya, bukan tengah layar', () => {
  assert.deepEqual(
    read(
      'https://www.google.com/maps/place/Padma+Hotel+Bandung/@-6.8645522,107.6083352,17z/data=!4m6!3m5!1s0x2e69f171544a13a1:0xdde9b90dc7cb3332!8m2!3d-6.8646001!4d107.609097!16s%2Fg%2F122fpv58?entry=tts'
    ),
    { point: { lat: -6.8646001, lng: 107.609097 }, name: 'Padma Hotel Bandung', address: 'Padma Hotel Bandung' }
  );
  const cafe = read('https://www.google.com/maps/place/Harade+Cafe+%26+Resto/@-7.02,107.74,11z/data=!3d-6.933939!4d107.7224286');
  assert.equal(cafe?.name, 'Harade Cafe & Resto');
  const hall = read('https://www.google.com.au/maps/place/Balai+Sarbini/@-6.21,106.81,17z/data=!3d-6.219692!4d106.8144862?shorturl=1');
  assert.equal(hall?.point?.lng, 106.8144862);
});

test('tautan dari HP: nama dan alamat tanpa titik', () => {
  assert.deepEqual(read('https://maps.google.com/?q=Kopi+Toko+Djawa,+Jl.+Braga+No.81,+Kota+Bandung&ftid=0x2e68e7:0xfa&entry=gps&g_st=ic'), {
    point: null,
    name: 'Kopi Toko Djawa',
    address: 'Kopi Toko Djawa, Jl. Braga No.81, Kota Bandung',
  });
  assert.deepEqual(
    read('https://www.google.com/maps/place/Orla+6B,+00-143+Warszawa/data=!4m2!3m1!1s0x471ecc7cd823afb5:0x9b37f167706153a5?utm_source=mstt_1'),
    { point: null, name: 'Orla 6B', address: 'Orla 6B, 00-143 Warszawa' }
  );
});

test('titik yang tertulis di tautannya', () => {
  for (const url of [
    'https://maps.google.com/?q=-6.2,106.8&entry=gps',
    'https://www.google.com/maps/search/?api=1&query=-6.2%2C106.8',
    'https://www.google.com/maps?q=loc:-6.2,106.8',
    'https://www.google.com/maps/dir/?api=1&destination=-6.2,106.8',
    'https://maps.google.co.id/maps?ll=-6.2,106.8&z=17',
    'https://www.google.com/maps/@-6.2,106.8,15z',
    'https://www.google.com/maps/place/-6.2,106.8',
    `https://www.google.com/maps/place/6%C2%B012'00.0%22S+106%C2%B048'00.0%22E/@-6.1,106.7,17z/data=!3d-6.2!4d106.8`,
    'https://consent.google.com/m?continue=https%3A%2F%2Fmaps.google.com%2F%3Fq%3D-6.2%2C106.8&gl=NL',
  ])
    assert.deepEqual(read(url), { point: { lat: -6.2, lng: 106.8 }, name: '', address: '' }, url);
});

test('rute memakai tujuannya; profil dan kode tempat bukan tempat', () => {
  assert.deepEqual(
    read('https://www.google.com/maps/dir/A+Station/Visitors+Hostel/data=!4m14!3d30.7!4d76.8!1m5!3d30.6632261!4d76.7228597!3e0'),
    { point: { lat: 30.6632261, lng: 76.7228597 }, name: 'Visitors Hostel', address: 'Visitors Hostel' }
  );
  assert.equal(read('https://www.google.com/maps/contrib/117404131810782369638?g_st=ac'), null);
  assert.equal(read('https://maps.google.com/?cid=5417713210061540591&hl=in'), null);
});

test('menemukan tautan di dalam teks', () => {
  const url = findMapsUrl('Kopi Kenangan\nhttps://maps.app.goo.gl/BFgoz72t6ZDwZvHj6?g_st=ic');
  assert.equal(url?.href, 'https://maps.app.goo.gl/BFgoz72t6ZDwZvHj6?g_st=ic');
  assert.ok(isShortMapsLink(url!));
  assert.equal(findMapsUrl('maps.app.goo.gl/abc')?.href, 'https://maps.app.goo.gl/abc');
  assert.ok(isShortMapsLink(findMapsUrl('https://goo.gl/maps/abc')!));
  for (const text of [
    'kopi',
    'https://goo.gl/abc',
    'https://evil.com/maps/place/x',
    'https://maps.google.com.evil.com/?q=1,2',
    'https://maps.app.goo.gl.evil.com/abc',
    'https://google.com/search?q=kopi',
  ])
    assert.equal(findMapsUrl(text), null, text);
});

test('urutan pencarian alamat', () => {
  assert.deepEqual(
    searchSteps('Padma Hotel Bandung, Jl. Rancabentang No.56-58, Ciumbuleuit, Kec. Cidadap, Kota Bandung, Jawa Barat 40142'),
    [
      { query: 'Padma Hotel Bandung, Bandung', precision: 'place' },
      { query: 'Jl. Rancabentang, Bandung', precision: 'street' },
      { query: 'Cidadap, Bandung', precision: 'area' },
    ]
  );
  assert.deepEqual(searchSteps('Jl. Braga No.81, Braga, Kec. Sumur Bandung, Kota Bandung')[0], { query: 'Jl. Braga, Bandung', precision: 'street' });
  assert.equal(
    searchSteps('Nihonbashi Kaisen, 3 Chome-2-15 Kagurazaka, Shinjuku City, Tokyo 162-0825, Japan')[0].query,
    'Nihonbashi Kaisen, Tokyo 162-0825, Japan'
  );
  assert.deepEqual(searchSteps('Monas'), [{ query: 'Monas', precision: 'place' }]);
  assert.deepEqual(searchSteps(''), []);
});
