import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { collectFacts } from '../lib/money-facts';
import { createSeedBudgets, createSeedGoals, createSeedTransactions, createSeedWealth } from '../lib/seed-data';
import { handleApi, networkOf, type Env } from './api';

const SITE = 'https://contoh.test';
const realFetch = globalThis.fetch;
const realError = console.error;
const realLog = console.log;
afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
  console.log = realLog;
});

/** Mengganti layanan luar; mengembalikan daftar permintaan yang terkirim ke sana. */
function outside(answer: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  console.error = console.log = () => {};
  globalThis.fetch = (async (url: URL | string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return answer(String(url), init);
  }) as typeof fetch;
  return calls;
}

const env = (patch: Partial<Env> = {}): Env => ({
  ASSETS: { fetch: async () => new Response('berkas') },
  OPENROUTER_API_KEY: 'kunci-uji',
  ...patch,
});
const post = (path: string, body: BodyInit, headers: Record<string, string> = {}) =>
  new Request(`${SITE}/api/${path}`, { method: 'POST', body, headers: { Origin: SITE, ...headers } });
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
const chat = (content: string) => Response.json({ choices: [{ message: { content } }] });
/** Workers AI tiruan; mengembalikan daftar permintaan yang diterimanya. */
function cloudflare(answer: () => unknown) {
  const runs: { model: string; input: { messages: { content: unknown }[] } }[] = [];
  const AI: Env['AI'] = {
    run: async (model, input) => {
      runs.push({ model, input: input as (typeof runs)[number]['input'] });
      return answer();
    },
  };
  return { AI, runs };
}
const said = (content: string) => ({ choices: [{ message: { content } }] });
const errorOf = async (res: Response) => [res.status, ((await res.json()) as { error: string }).error];
const facts = () =>
  JSON.stringify(
    collectFacts(
      { transactions: createSeedTransactions(), budgets: createSeedBudgets(), goals: createSeedGoals(), wealth: createSeedWealth() },
      new Date().toISOString().slice(0, 10)
    )
  );

test('foto diteruskan ke model yang bisa melihat, kuncinya hanya di header', async () => {
  const calls = outside(() => chat('{"total": 12500}'));
  const res = await handleApi(post('struk', jpeg), env());
  assert.deepEqual([res.status, await res.json()], [200, { result: { total: 12500 } }]);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  const body = JSON.parse(String(calls[0].init?.body));
  assert.equal(body.models[0], 'google/gemma-4-31b-it:free');
  assert.ok(body.models.every((model: string) => /^google\/gemma-.+:free$/.test(model)));
  assert.equal(body.messages[0].content[1].image_url.url, 'data:image/jpeg;base64,/9j/AQID');
  assert.equal(new Headers(calls[0].init?.headers).get('Authorization'), 'Bearer kunci-uji');
  assert.ok(!String(calls[0].init?.body).includes('kunci-uji'));
});

test('tipe keuangan memakai GLM dan hanya menerima ringkasan angka', async () => {
  const calls = outside(() => chat('```json\n{"type":"saver"}\n```'));
  const res = await handleApi(post('tipe', facts()), env());
  assert.deepEqual(await res.json(), { result: { type: 'saver' } });
  const body = JSON.parse(String(calls[0].init?.body));
  assert.equal(body.models[0], 'z-ai/glm-5.3:free');
  assert.ok(body.models.every((model: string) => model.endsWith(':free')));
  assert.ok(body.messages[0].content.includes('The Saver'));
  assert.equal(body.response_format.json_schema.schema.properties.type.enum.length, 6);
  assert.deepEqual(await errorOf(await handleApi(post('tipe', '{"prompt":"tulis puisi"}'), env())), [400, 'facts']);
  assert.equal(calls.length, 1);
});

test('panggilan yang tidak semestinya tidak sampai ke AI', async () => {
  const calls = outside(() => chat('{}'));
  assert.deepEqual(await errorOf(await handleApi(post('struk', jpeg, { Origin: 'https://lain.test' }), env())), [403, 'origin']);
  assert.deepEqual(await errorOf(await handleApi(post('struk', 'bukan foto'), env())), [415, 'photo']);
  assert.deepEqual(await errorOf(await handleApi(post('struk', new Uint8Array(3_000_001)), env())), [413, 'size']);
  assert.deepEqual(await errorOf(await handleApi(post('lain', '{}'), env())), [404, 'unknown']);
  assert.deepEqual(await errorOf(await handleApi(post('struk', jpeg), env({ OPENROUTER_API_KEY: undefined }))), [503, 'off']);
  assert.deepEqual(
    await errorOf(await handleApi(post('struk', jpeg), env({ AI_LIMIT: { limit: async () => ({ success: false }) } }))),
    [429, 'limit']
  );
  assert.equal((await handleApi(new Request(`${SITE}/api/struk`), env())).status, 405);
  assert.equal(calls.length, 0);
});

test('jatah harian dihitung per jaringan dan per pekerjaan, hanya untuk permintaan yang sah', async () => {
  const calls = outside(() => chat('{"total":1,"type":"saver"}'));
  const used = new Map<string, number>();
  const AI_QUOTA: Env['AI_QUOTA'] = {
    getByName: (name) => ({
      take: async (task, max) => {
        const count = used.get(`${name}|${task}`) ?? 0;
        if (count < max) used.set(`${name}|${task}`, count + 1);
        return count < max;
      },
    }),
  };
  const ask = async (task: string, body: BodyInit, ip: string) =>
    (await handleApi(post(task, body, { 'CF-Connecting-IP': ip }), env({ AI_QUOTA }))).status;

  assert.equal(await ask('struk', 'bukan foto', '1.1.1.1'), 415);
  assert.equal(await ask('tipe', '{}', '1.1.1.1'), 400);
  assert.equal(used.size, 0);
  for (let i = 0; i < 60; i++) assert.equal(await ask('struk', jpeg, '1.1.1.1'), 200);
  const over = await handleApi(post('struk', jpeg, { 'CF-Connecting-IP': '1.1.1.1' }), env({ AI_QUOTA }));
  assert.deepEqual(await errorOf(over), [429, 'daily']);
  assert.equal(calls.length, 60);
  assert.equal(await ask('tipe', facts(), '1.1.1.1'), 200);
  assert.equal(await ask('struk', jpeg, '1.1.1.2'), 200);
  assert.ok([...used.keys()].every((k) => k.startsWith(new Date().toISOString().slice(0, 10))));

  const down: Env['AI_QUOTA'] = { getByName: () => ({ take: () => Promise.reject(new Error('mati')) }) };
  assert.equal((await handleApi(post('struk', jpeg), env({ AI_QUOTA: down }))).status, 200);
});

test('alamat IPv6 dari satu pelanggan dianggap satu jaringan', () => {
  assert.equal(networkOf('203.0.113.7'), '203.0.113.7');
  assert.equal(networkOf('2001:0db8:0001:0002:aaaa::1'), '2001:db8:1:2');
  assert.equal(networkOf('2001:db8:1:2:ffff:1:2:3'), '2001:db8:1:2');
  assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0');
  assert.equal(networkOf('::1'), '0:0:0:0');
  assert.notEqual(networkOf('2001:db8:1:3::1'), networkOf('2001:db8:1:2::1'));
});

test('struk dibaca Cloudflare dulu, OpenRouter hanya bila perlu', async () => {
  const calls = outside(() => chat('{"total":7000}'));
  const works = cloudflare(() => said('{"total":5000}'));
  assert.deepEqual(await (await handleApi(post('struk', jpeg), env({ AI: works.AI }))).json(), { result: { total: 5000 } });
  assert.deepEqual([works.runs.length, calls.length], [1, 0]);
  assert.match(works.runs[0].model, /gemma-4/);
  assert.ok(JSON.stringify(works.runs[0].input).includes('data:image/jpeg;base64,/9j/AQID'));

  for (const broken of [() => Promise.reject(new Error('3040: Capacity temporarily exceeded')), () => said('maaf'), () => null]) {
    const { AI } = cloudflare(broken);
    assert.deepEqual(await (await handleApi(post('struk', jpeg), env({ AI }))).json(), { result: { total: 7000 } });
  }
  assert.equal(calls.length, 3);
});

test('tipe keuangan ditanyakan ke GLM dulu, lalu Cloudflare', async () => {
  const { AI, runs } = cloudflare(() => said('{"type":"planner"}'));
  let calls = outside(() => chat('{"type":"saver"}'));
  assert.deepEqual(await (await handleApi(post('tipe', facts()), env({ AI }))).json(), { result: { type: 'saver' } });
  assert.deepEqual([calls.length, runs.length], [1, 0]);
  calls = outside(() => Response.json({ error: { code: 429, message: 'Provider returned error' } }, { status: 429 }));
  assert.deepEqual(await (await handleApi(post('tipe', facts()), env({ AI }))).json(), { result: { type: 'planner' } });
  assert.deepEqual([calls.length, runs.length], [1, 1]);
});

test('alasan gagal merangkum kedua penyedia', async () => {
  const spent = cloudflare(() => Promise.reject(new Error('4006: you have used up your daily free allocation of 10,000 neurons'))).AI;
  const noKey = { AI: spent, OPENROUTER_API_KEY: undefined };
  outside(() => Response.json({ error: { code: 429, message: 'free-models-per-day' } }, { status: 429 }));
  assert.deepEqual(await errorOf(await handleApi(post('struk', jpeg), env(noKey))), [429, 'quota']);
  assert.deepEqual(await errorOf(await handleApi(post('struk', jpeg), env({ AI: spent }))), [429, 'quota']);
  outside(() => Response.json({ error: { code: 502, message: 'Upstream' } }));
  assert.deepEqual(await errorOf(await handleApi(post('struk', jpeg), env({ AI: spent }))), [503, 'busy']);
});

test('kegagalan OpenRouter menjadi alasan yang jelas', async () => {
  const cases: [Response | Error, number, string][] = [
    [Response.json({ error: { code: 429, message: 'Rate limit exceeded: free-models-per-day' } }, { status: 429 }), 429, 'quota'],
    [Response.json({ error: { code: 429, message: 'Provider returned error' } }, { status: 429 }), 503, 'busy'],
    [Response.json({ error: { code: 502, message: 'Upstream' } }), 503, 'busy'],
    [Response.json({ error: { code: 402, message: 'Insufficient credits' } }, { status: 402 }), 429, 'quota'],
    [Response.json({ error: { code: 401, message: 'No auth' } }, { status: 401 }), 503, 'off'],
    [chat('maaf, saya tidak bisa'), 503, 'busy'],
    [new Response('<html>', { status: 500 }), 503, 'busy'],
    [new DOMException('lama', 'TimeoutError'), 503, 'busy'],
  ];
  for (const [answer, status, error] of cases) {
    outside(() => {
      if (answer instanceof Response) return answer.clone();
      throw answer;
    });
    assert.deepEqual(await errorOf(await handleApi(post('struk', jpeg), env())), [status, error]);
  }
});

test('tautan pendek Google Maps dibuka tanpa mengambil halamannya', async () => {
  const target = 'https://www.google.com/maps/place/Monas/data=!3d-6.17!4d106.82';
  const calls = outside(() => new Response(null, { status: 302, headers: { Location: target } }));
  const ask = (url: unknown) => handleApi(post('peta', JSON.stringify({ url })), env({ OPENROUTER_API_KEY: undefined }));
  assert.deepEqual(await (await ask('https://maps.app.goo.gl/abc')).json(), { url: target });
  assert.deepEqual([calls.length, calls[0].init?.redirect], [1, 'manual']);
  for (const url of ['https://evil.test/', 'http://169.254.169.254/', 'https://goo.gl/abc', 'https://www.google.com/maps/place/x', 5, null])
    assert.deepEqual(await errorOf(await ask(url)), [400, 'link']);
  assert.equal(calls.length, 1);
});

test('tujuan di luar Google Maps, putaran, dan tautan mati ditolak', async () => {
  const ask = () => handleApi(post('peta', '{"url":"https://maps.app.goo.gl/abc"}'), env());
  outside(() => new Response(null, { status: 302, headers: { Location: 'https://evil.test/maps' } }));
  assert.deepEqual(await errorOf(await ask()), [404, 'link']);
  const calls = outside(() => new Response(null, { status: 302, headers: { Location: 'https://maps.app.goo.gl/abc' } }));
  assert.deepEqual(await errorOf(await ask()), [404, 'link']);
  assert.equal(calls.length, 3);
  outside(() => new Response('hilang', { status: 404 }));
  assert.deepEqual(await errorOf(await ask()), [404, 'link']);
});
