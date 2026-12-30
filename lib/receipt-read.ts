import { AiError, askAi, problemText } from './ask-ai';
import { shrinkPhoto } from './photos';
import { readAiReceipt } from './receipt-ai';
import { ScanError, scanReceipt, warmScanner, type ScanProgress } from './receipt-scan';
import type { OcrReceiptResult } from './types';

export type Reader = 'ai' | 'device';

const READER_KEY = 'cuanchill_pembaca_struk';

/** AI kecuali pengguna memilih fotonya tetap di perangkat. */
export function savedReader(): Reader {
  try {
    return window.localStorage.getItem(READER_KEY) === 'device' ? 'device' : 'ai';
  } catch {
    return 'ai';
  }
}

export function rememberReader(reader: Reader) {
  try {
    window.localStorage.setItem(READER_KEY, reader);
  } catch {
    // hanya untuk kenyamanan, boleh gagal
  }
}

/** Kemajuan membaca; `ratio` kosong selama menunggu AI karena lamanya tidak bisa diketahui. */
export type ReadProgress = { message: string; ratio: number | null };

export interface ReceiptRead {
  result: OcrReceiptResult;
  reader: Reader;
  /** Kenapa bukan AI yang membaca, siap ditampilkan */
  note: string | null;
}

// Struk bisa sangat panjang: hurufnya harus tetap terbaca setelah dikecilkan
const AI_PHOTO = { maxSide: 2600, maxPixels: 1_900_000, quality: 0.8 };

async function askReader(photo: Blob, signal: AbortSignal): Promise<OcrReceiptResult | null> {
  const small = await shrinkPhoto(photo, AI_PHOTO).catch(() => {
    throw new ScanError('Foto ini tidak bisa dibuka. Gunakan gambar JPG, PNG, atau WebP.');
  });
  return readAiReceipt(await askAi('struk', small, signal));
}

/** AI lebih dulu; bila tidak bisa, atau totalnya tidak terbaca, Tesseract di perangkat ini. */
export async function readReceipt(
  photo: Blob,
  reader: Reader,
  onProgress: (p: ReadProgress) => void,
  signal: AbortSignal
): Promise<ReceiptRead> {
  const onDevice = (p: ScanProgress) => onProgress(p);
  if (reader === 'device') return { result: await scanReceipt(photo, onDevice), reader, note: null };

  onProgress({ message: 'AI sedang membaca struk...', ratio: null });
  let seen: OcrReceiptResult | null = null;
  let why = 'AI tidak menemukan total di foto ini.';
  try {
    seen = await askReader(photo, signal);
    if (seen?.total) return { result: seen, reader: 'ai', note: null };
  } catch (err) {
    if (signal.aborted || err instanceof ScanError) throw err;
    why = problemText(err instanceof AiError ? err.problem : 'busy');
  }

  onProgress({ message: `${why} Dibaca di perangkat ini...`, ratio: 0 });
  warmScanner();
  try {
    const result = await scanReceipt(photo, onDevice);
    // Nama toko dan barang dari AI masih lebih baik daripada struk yang tidak terbaca sama sekali
    if (seen && !result.total) return { result: seen, reader: 'ai', note: null };
    return { result, reader: 'device', note: `${why} Struk ini dibaca di perangkat Anda.` };
  } catch (err) {
    if (seen && !signal.aborted) return { result: seen, reader: 'ai', note: null };
    throw err;
  }
}
