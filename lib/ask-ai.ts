/* Pintu ke AI di server aplikasi ini (`worker/`). Kunci API-nya hanya ada di server. */

/** Alasan AI tidak menjawab; aplikasi lalu memakai cara di perangkat. */
export type AiProblem =
  /** Kuota harian model gratis habis */
  | 'quota'
  /** Jatah harian untuk jaringan pengguna ini habis */
  | 'daily'
  /** Terlalu banyak permintaan dalam semenit */
  | 'limit'
  /** Belum ada kunci API di server */
  | 'off'
  /** Tidak ada internet atau servernya tidak terjangkau */
  | 'offline'
  /** Model sedang sibuk, terlalu lama, atau jawabannya tidak bisa dipakai */
  | 'busy';

export class AiError extends Error {
  constructor(readonly problem: AiProblem) {
    super(problem);
  }
}

const PROBLEMS: readonly string[] = ['quota', 'daily', 'limit', 'off', 'busy'];

export async function askAi(task: 'struk' | 'tipe', body: Blob | string, signal?: AbortSignal): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`/api/${task}`, {
      method: 'POST',
      headers: { 'Content-Type': typeof body === 'string' ? 'application/json' : 'image/jpeg' },
      body,
      signal: AbortSignal.any([AbortSignal.timeout(60_000), ...(signal ? [signal] : [])]),
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new AiError(err instanceof DOMException && err.name === 'TimeoutError' ? 'busy' : 'offline');
  }
  const answer = (await res.json().catch(() => null)) as { result?: unknown; error?: string } | null;
  if (res.ok && answer?.result) return answer.result;
  throw new AiError(PROBLEMS.includes(answer?.error ?? '') ? (answer!.error as AiProblem) : 'busy');
}

/** Kalimat untuk pengguna, dilanjutkan dengan apa yang dipakai sebagai gantinya. */
export function problemText(problem: AiProblem): string {
  switch (problem) {
    case 'quota':
      return 'Kuota AI gratis hari ini sudah habis.';
    case 'daily':
      return 'Jatah AI untuk jaringan internet Anda sudah habis dan pulih pukul 07.00 WIB.';
    case 'limit':
      return 'AI baru saja dipakai beberapa kali. Coba lagi semenit lagi.';
    case 'off':
      return 'AI belum diaktifkan di situs ini.';
    case 'offline':
      return 'AI tidak bisa dihubungi. Periksa koneksi internet.';
    case 'busy':
      return 'AI sedang sibuk.';
  }
}
