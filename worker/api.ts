import { isMapsUrl, isShortMapsLink } from '../lib/maps-link';
import { CLOUDFLARE_MODEL, OPENROUTER_PHOTO, OPENROUTER_TEXT, adviceQuestion, receiptQuestion } from './tasks';

interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** Workers AI, jatah gratis harian milik akun Cloudflare */
  AI?: { run(model: string, input: object): Promise<unknown> };
  /** Secret di Cloudflare */
  OPENROUTER_API_KEY?: string;
  /** Kuota AI dipakai bersama, jadi satu orang tidak boleh menghabiskannya dalam semenit */
  AI_LIMIT?: RateLimit;
  MAPS_LIMIT?: RateLimit;
  /** Jatah harian per jaringan, lihat `quota.ts` */
  AI_QUOTA?: { getByName(name: string): { take(task: string, max: number): Promise<boolean> } };
}

const MAX_PHOTO = 3_000_000;
const MAX_JSON = 20_000;
/** Per jaringan per hari. Jauh di atas pemakaian satu keluarga, jauh di bawah kuota gratis semua pengguna. */
const DAILY = { struk: 60, tipe: 15 };
/** Per penyedia. Keduanya harus muat dalam batas tunggu browser, 60 detik. */
const PATIENCE = 25_000;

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

interface ModelAnswer {
  choices?: { message?: { content?: string | null } }[];
  error?: { code?: number; message?: string; metadata?: { provider_name?: string; raw?: unknown } };
}
type Problem = 'quota' | 'off' | 'busy';
/** Jawaban AI berupa objek, atau kenapa tidak ada */
type Asked = object | Problem;

function readAnswer(answer: ModelAnswer | null): Asked {
  const result = parseJson(answer?.choices?.[0]?.message?.content ?? '');
  return typeof result === 'object' && result !== null ? result : 'busy';
}

async function askCloudflare(question: object, { AI }: Env): Promise<Asked> {
  if (!AI) return 'off';
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = await Promise.race([
      AI.run(CLOUDFLARE_MODEL, { ...question, chat_template_kwargs: { enable_thinking: false } }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('terlalu lama')), PATIENCE);
      }),
    ]);
    return readAnswer(answer as ModelAnswer);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('workers ai', message.slice(0, 300));
    // 4006: jatah neuron gratis hari ini habis
    return /\b4006\b|daily free allocation/i.test(message) ? 'quota' : 'busy';
  } finally {
    clearTimeout(timer);
  }
}

async function askOpenRouter(question: object, choice: object, { OPENROUTER_API_KEY: key }: Env): Promise<Asked> {
  if (!key) return 'off';
  let status = 0;
  let answer: ModelAnswer | null;
  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...question, ...choice }),
      signal: AbortSignal.timeout(PATIENCE),
    });
    status = res.status;
    answer = await res.json();
  } catch (err) {
    console.error('openrouter', status, err instanceof Error ? err.name : 'gagal');
    return 'busy';
  }
  // Galat dari penyedia model bisa datang di dalam jawaban berstatus 200
  const problem = answer?.error;
  if (!problem && status === 200) return readAnswer(answer);
  const code = problem?.code ?? status;
  const message = problem?.message ?? '';
  const { provider_name = '', raw = '' } = problem?.metadata ?? {};
  console.error('openrouter', status, code, `${message} | ${provider_name} | ${JSON.stringify(raw)}`.slice(0, 400));
  if (code === 402 || /per-day/i.test(message)) return 'quota';
  return code === 401 ? 'off' : 'busy';
}

/** Bertanya ke penyedia berikutnya selama yang sebelumnya tidak menjawab. */
async function askInTurn(providers: (() => Promise<Asked>)[]): Promise<Response> {
  const problems: Problem[] = [];
  for (const ask of providers) {
    const answer = await ask();
    if (typeof answer === 'object') return reply(200, { result: answer });
    if (answer !== 'off') problems.push(answer);
  }
  if (!problems.length) return fail(503, 'off');
  return problems.every((p) => p === 'quota') ? fail(429, 'quota') : fail(503, 'busy');
}

/** Satu jaringan: satu alamat IPv4, atau /64 pada IPv6 karena satu pelanggan mendapat seluruh blok itu. */
export function networkOf(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::').map((part) => (part ? part.split(':') : []));
  const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return groups
    .slice(0, 4)
    .map((g) => (parseInt(g, 16) || 0).toString(16))
    .join(':');
}

/** Harinya menurut UTC, sama dengan kuota gratis Cloudflare dan OpenRouter: berganti pukul 07.00 WIB. */
async function withinDay(task: keyof typeof DAILY, network: string, { AI_QUOTA }: Env): Promise<boolean> {
  if (!AI_QUOTA) return true;
  const day = new Date().toISOString().slice(0, 10);
  try {
    return await AI_QUOTA.getByName(`${day}|${network}`).take(task, DAILY[task]);
  } catch (err) {
    // Penghitungnya sedang tidak bisa dihubungi: batas per menit tetap berlaku
    console.error('jatah harian', err instanceof Error ? err.message : 'gagal');
    return true;
  }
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
  const network = networkOf(request.headers.get('CF-Connecting-IP') ?? 'unknown');
  if (limiter && !(await limiter.limit({ key: network })).success) return fail(429, 'limit');

  if (task !== 'peta' && !env.AI && !env.OPENROUTER_API_KEY) return fail(503, 'off');

  const body = await readBody(request, task === 'struk' ? MAX_PHOTO : MAX_JSON);
  if (!body?.byteLength) return fail(413, 'size');

  if (task === 'struk') {
    if (body[0] !== 0xff || body[1] !== 0xd8 || body[2] !== 0xff) return fail(415, 'photo');
    if (!(await withinDay('struk', network, env))) return fail(429, 'daily');
    const question = receiptQuestion((body as Uint8Array & { toBase64(): string }).toBase64());
    return askInTurn([() => askCloudflare(question, env), () => askOpenRouter(question, OPENROUTER_PHOTO, env)]);
  }
  const json = parseJson(new TextDecoder().decode(body));
  if (task === 'peta') return openMapsLink((json as { url?: unknown } | null)?.url);
  const question = adviceQuestion(json);
  if (!question) return fail(400, 'facts');
  if (!(await withinDay('tipe', network, env))) return fail(429, 'daily');
  return askInTurn([() => askOpenRouter(question, OPENROUTER_TEXT, env), () => askCloudflare(question, env)]);
}
