import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { handleOcr } from './ocr';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const request = (body: unknown) =>
  new Request('http://localhost/api/ocr', { method: 'POST', body: JSON.stringify(body) });
const image = { imageBase64: 'data:image/png;base64,' + 'A'.repeat(80), mimeType: 'image/png' };

function mockGemini(status: number, payload: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Response.json(payload, { status });
  }) as unknown as typeof fetch;
  return calls;
}

test('handleOcr menolak gambar yang tidak valid', async () => {
  assert.equal((await handleOcr(request({ ...image, mimeType: 'image/gif' }), 'k')).status, 400);
  assert.equal((await handleOcr(request({ imageBase64: 'x' }), 'k')).status, 400);
});

test('handleOcr memberi tahu jika kunci belum diatur', async () => {
  assert.equal((await handleOcr(request(image), undefined)).status, 503);
});

test('handleOcr mengirim gambar tanpa awalan data URL dan merapikan hasilnya', async () => {
  const calls = mockGemini(200, {
    steps: [
      { type: 'thought' },
      {
        type: 'model_output',
        content: [
          {
            type: 'text',
            text: JSON.stringify({ merchant: 'Warung', total: 95460.4, date: 'kemarin', category: 'Aneh' }),
          },
        ],
      },
    ],
  });
  const res = await handleOcr(request(image), 'kunci');
  const data = (await res.json()) as Record<string, unknown>;

  assert.equal(res.status, 200);
  assert.equal(data.merchant, 'Warung');
  assert.equal(data.total, 95460);
  assert.equal(data.category, 'Lainnya');
  assert.equal(data.time, '12:00');
  assert.match(String(data.date), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Headers(calls[0].init.headers).get('x-goog-api-key'), 'kunci');
  assert.equal(JSON.parse(String(calls[0].init.body)).input[0].data, 'A'.repeat(80));
});

test('handleOcr menerjemahkan galat Gemini', async () => {
  mockGemini(400, { error: { details: [{ reason: 'API_KEY_INVALID' }] } });
  assert.equal((await handleOcr(request(image), 'k')).status, 403);
  mockGemini(429, { error: { status: 'RESOURCE_EXHAUSTED' } });
  assert.equal((await handleOcr(request(image), 'k')).status, 429);
  mockGemini(200, { steps: [] });
  assert.equal((await handleOcr(request(image), 'k')).status, 422);
});
