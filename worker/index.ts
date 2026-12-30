import { handleApi, type Env } from './api';

export { AiQuota } from './quota';

const worker = {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname.startsWith('/api/')) return handleApi(request, env);

    // Selain /api, hanya dipanggil saat berkas yang diminta tidak ada; berkas lain dilayani langsung.
    // Aturan cache setahun di _headers ikut menempel pada jawaban 404. Tanpa ini,
    // pengunjung yang datang saat versi baru sedang menyebar akan menyimpan "tidak
    // ditemukan" itu di browsernya dan melihat situs rusak sampai versi berikutnya.
    const found = await env.ASSETS.fetch(request);
    if (found.ok) return found;
    const response = new Response(found.body, found);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  },
};

export default worker;
