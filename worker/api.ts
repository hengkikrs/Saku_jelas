import { isMapsUrl, isShortMapsLink } from '../lib/maps-link';
import { adviceRequest, receiptRequest } from './tasks';

interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** Secret di Cloudflare; tanpa ini aplikasi memakai cara di perangkat */
  OPENROUTER_API_KEY?: string;
  /** Kuota AI dipakai bersama, jadi satu orang tidak boleh menghabiskannya dalam semenit */
  AI_LIMIT?: RateLimit;
  MAPS_LIMIT?: RateLimit;
}

const MAX_PHOTO = 3_000_000;
const MAX_JSON = 20_000;
/** Model gratis kadang antre; lebih lama dari ini lebih cepat dibaca di perangkat */
const PATIENCE = 45_000;

const reply = (status: number, body: object) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (status: number, error: string) => reply(status, { error });

/** Isi permintaan, atau null bila melebihi batas. Header Content-Length tidak bisa dipercaya sendirian. */
async function readBody(request: Request, max: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get('Content-Length') ?? 0) > max || !request.body) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (const reader = request.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return all;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // Sebagian model tetap membungkus JSON-nya dengan ``` atau kalimat pembuka
    const inside = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
    try {
      return JSON.parse(inside);
    } catch {
      return null;
    }
  }
}

async function askModel(body: object, key: string): Promise<Response> {
  let status = 0;
  let answer: { choices?: { message?: { content?: string | null } }[]; error?: { code?: number; message?: string } } | null;
  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(PATIENCE),
    });
    status = res.status;
    answer = await res.json();
  } catch (err) {
    console.error('openrouter', status, err instanceof Error ? err.name : 'gagal');
    return fail(504, 'busy');
  }
  // Galat dari penyedia model bisa datang di dalam jawaban berstatus 200
  const problem = answer?.error;
  if (problem || status !== 200) {
    const code = problem?.code ?? status;
    const message = problem?.message ?? '';
    console.error('openrouter', status, code, message.slice(0, 200));
    if (code === 402 || /per-day/i.test(message)) return fail(429, 'quota');
    if (code === 401) return fail(503, 'off');
    return fail(503, 'busy');
  }
  const result = parseJson(answer?.choices?.[0]?.message?.content ?? '');
  return typeof result === 'object' && result !== null ? reply(200, { result }) : fail(502, 'busy');
}

/** Membuka tautan pendek Google Maps. Hanya tujuan pengalihannya yang dibaca, halamannya tidak diambil. */
async function openMapsLink(raw: unknown): Promise<Response> {
  if (typeof raw !== 'string' || !URL.canParse(raw)) return fail(400, 'link');
  let url = new URL(raw);
  if (!isShortMapsLink(url)) return fail(400, 'link');
  for (let hop = 0; hop < 3 && isShortMapsLink(url); hop++) {
    url.protocol = 'https:';
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8000) }).catch(() => null);
    const next = res?.headers.get('Location');
    void res?.body?.cancel();
    if (!next || !URL.canParse(next, url)) return fail(404, 'link');
    url = new URL(next, url);
  }
  const google = isMapsUrl(url) || url.host === 'consent.google.com';
  return google && !isShortMapsLink(url) ? reply(200, { url: url.href }) : fail(404, 'link');
}

export async function handleApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const task = url.pathname.slice('/api/'.length);
  if (!['struk', 'tipe', 'peta'].includes(task)) return fail(404, 'unknown');
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  // Kuotanya milik pemilik aplikasi, jadi panggilan dari situs lain ditolak
  if (request.headers.get('Origin') !== url.origin) return fail(403, 'origin');

  const limiter = task === 'peta' ? env.MAPS_LIMIT : env.AI_LIMIT;
  const visitor = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (limiter && !(await limiter.limit({ key: visitor })).success) return fail(429, 'limit');

  const key = env.OPENROUTER_API_KEY;
  if (task !== 'peta' && !key) return fail(503, 'off');

  const body = await readBody(request, task === 'struk' ? MAX_PHOTO : MAX_JSON);
  if (!body?.byteLength) return fail(413, 'size');

  if (task === 'struk') {
    if (body[0] !== 0xff || body[1] !== 0xd8 || body[2] !== 0xff) return fail(415, 'photo');
    return askModel(receiptRequest((body as Uint8Array & { toBase64(): string }).toBase64()), key!);
  }
  const json = parseJson(new TextDecoder().decode(body));
  if (task === 'peta') return openMapsLink((json as { url?: unknown } | null)?.url);
  const question = adviceRequest(json);
  return question ? askModel(question, key!) : fail(400, 'facts');
}
