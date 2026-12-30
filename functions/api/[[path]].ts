/**
 * Pages meneruskan /api ke Worker `cuanchill` lewat service binding `API`, supaya
 * kunci OpenRouter cukup disimpan di satu tempat.
 */
export const onRequest = ({ request, env }: { request: Request; env: { API?: { fetch(request: Request): Promise<Response> } } }) =>
  env.API?.fetch(request) ?? Response.json({ error: 'off' }, { status: 503 });
