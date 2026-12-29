import { handleOcr } from '../lib/ocr';

interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
  GEMINI_API_KEY?: string;
}

/** Dipakai Cloudflare Workers dan Pages: API pindai struk, sisanya file statis. */
const worker = {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname !== '/api/ocr') return env.ASSETS.fetch(req);

    if (req.method !== 'POST') {
      return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    }
    // Kuota Gemini milik pemilik aplikasi, jadi tolak panggilan dari situs lain
    if (req.headers.get('Origin') !== url.origin) {
      return Response.json({ error: 'Permintaan ditolak.' }, { status: 403 });
    }
    return handleOcr(req, env.GEMINI_API_KEY);
  },
};

export default worker;
