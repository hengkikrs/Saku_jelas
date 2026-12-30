/**
 * Pindai struk langsung di perangkat dengan Tesseract: cadangan saat AI tidak bisa
 * dipakai, atau pilihan pengguna yang fotonya tidak ingin dikirim ke mana pun. Mesin
 * bacanya diunduh dari situs ini sendiri saat pertama dipakai, lalu tersimpan di browser.
 */
import type { Page, Worker } from 'tesseract.js';
import { prepareReceipt, type PrepareOptions } from './receipt-image';
import { parseReceipt, type ReceiptLine, type ReceiptReading } from './receipt-text';

/** Disalin dari node_modules oleh scripts/siapkan-ocr.mjs; naikkan bila versinya berubah. */
export const OCR_ASSETS = '/ocr/v7';

export interface ScanProgress {
  message: string;
  /** 0–1 */
  ratio: number;
}

/** Kegagalan yang pesannya siap ditampilkan ke pengguna. */
export class ScanError extends Error {}

type Pass = PrepareOptions & { sparse?: boolean };

// Diukur pada foto struk Indonesia sungguhan: lintasan kedua dan ketiga hanya
// dijalankan bila angka pada lintasan sebelumnya belum saling cocok.
export const PASSES: Pass[] = [
  { width: 800 },
  { width: 800, uniform: true },
  { width: 900, uniform: true, whole: true, sparse: true },
];

let engine: Promise<Worker> | null = null;
let report: (p: { status: string; progress: number }) => void = () => {};

function startEngine(): Promise<Worker> {
  engine ??= (async () => {
    const { createWorker, OEM } = await import('tesseract.js');
    // Bila data bahasa gagal diunduh, createWorker tidak pernah selesai dan hanya
    // melapor lewat errorHandler, jadi kegagalannya diteruskan dari sana.
    const worker = await new Promise<Worker>((resolve, reject) => {
      createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: `${OCR_ASSETS}/worker.min.js`,
        corePath: OCR_ASSETS,
        langPath: OCR_ASSETS,
        workerBlobURL: false,
        logger: (m) => report(m),
        errorHandler: reject,
      }).then(resolve, reject);
    });
    await worker.setParameters({ user_defined_dpi: '200' });
    return worker;
  })().catch((err) => {
    engine = null; // supaya bisa dicoba lagi setelah koneksi pulih
    throw err;
  });
  return engine;
}

/** Mulai mengunduh mesin baca selagi pengguna memilih foto, supaya hasilnya lebih cepat keluar. */
export function warmScanner() {
  void startEngine().catch(() => {});
}

/** Pemindaian terakhir; selesai (tanpa galat) saat tidak lagi memakai mesin baca. */
let lastScan: Promise<unknown> = Promise.resolve();

/** Lepas memori mesin baca saat halaman pindai ditutup. */
export function stopScanner() {
  const old = engine;
  engine = null;
  // Mesin yang dimatikan di tengah pekerjaan melempar galat, jadi tunggu pemindaiannya berhenti
  void Promise.all([old, lastScan]).then(([worker]) => worker?.terminate()).catch(() => {});
}

interface Segment {
  text: string;
  conf: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Susun potongan teks menjadi baris struk: nama barang di kiri sebaris dengan harganya di kanan. */
export function toLines(blocks: Page['blocks']): ReceiptLine[] {
  const words: Segment[][] = (blocks ?? [])
    .flatMap((b) => b.paragraphs)
    .flatMap((p) => p.lines)
    .map((l) =>
      l.words
        .filter((w) => /[a-z0-9]/i.test(w.text))
        .map((w) => ({ text: w.text, conf: w.confidence, ...w.bbox }))
    )
    .filter((l) => l.length);
  const segments = words.map((list) => ({
    words: list,
    y0: Math.min(...list.map((w) => w.y0)),
    y1: Math.max(...list.map((w) => w.y1)),
  }));
  segments.sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1);

  const rows: typeof segments = [];
  for (const s of segments) {
    const row = rows.findLast((r) => {
      const overlap = Math.min(r.y1, s.y1) - Math.max(r.y0, s.y0);
      const clash = r.words.some((a) => s.words.some((b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 4));
      return !clash && overlap > Math.min(r.y1 - r.y0, s.y1 - s.y0) * 0.55;
    });
    if (row) {
      row.words.push(...s.words);
      row.y0 = Math.min(row.y0, s.y0);
      row.y1 = Math.max(row.y1, s.y1);
    } else rows.push({ ...s, words: [...s.words] });
  }
  return rows.map(({ words: list }) => {
    list.sort((a, b) => a.x0 - b.x0);
    const heights = list.map((w) => w.y1 - w.y0).sort((a, b) => a - b);
    const size = heights[Math.floor(heights.length / 2)];
    let text = '';
    // Jarak lebar ditulis dua spasi, supaya "2   620 000" tidak terbaca 2.620.000
    list.forEach((w, i) => { text += (i ? (w.x0 - list[i - 1].x1 > size * 0.9 ? '  ' : ' ') : '') + w.text; });
    return { text, conf: list.reduce((n, w) => n + w.conf * w.text.length, 0) / list.reduce((n, w) => n + w.text.length, 0), size };
  });
}

export async function readPass(worker: Worker, image: ImageBitmap, { sparse, ...options }: Pass): Promise<ReceiptLine[]> {
  const { PSM } = await import('tesseract.js');
  await worker.setParameters({ tessedit_pageseg_mode: sparse ? PSM.SPARSE_TEXT : PSM.SINGLE_BLOCK });
  const { data } = await worker.recognize(prepareReceipt(image, options), {}, { text: false, blocks: true });
  return toLines(data.blocks);
}

/** Banyaknya huruf yang terbaca meyakinkan; hampir nol bila fotonya rebah atau terbalik. */
const legible = (lines: ReceiptLine[]) =>
  lines.filter((l) => l.conf > 60).reduce((n, l) => n + l.text.replace(/[^a-z0-9]/gi, '').length, 0);
const TOO_FEW = 22;

export function scanReceipt(photo: Blob, onProgress: (p: ScanProgress) => void): Promise<ReceiptReading> {
  const scan = runScan(photo, onProgress);
  lastScan = scan.catch(() => {});
  return scan;
}

async function runScan(photo: Blob, onProgress: (p: ScanProgress) => void): Promise<ReceiptReading> {
  let message = 'Menyiapkan pembaca struk...';
  let from = 0;
  let span = 0.3;
  let turn = 0;
  onProgress({ message, ratio: 0 });
  report = ({ status, progress }) => {
    if (status === 'recognizing text') onProgress({ message, ratio: from + span * progress });
    else if (status === 'loading language traineddata') onProgress({ message, ratio: 0.1 + 0.15 * progress });
  };
  const loading = startEngine();
  const mine = engine;
  const stopIfClosed = () => {
    if (engine !== mine) throw new ScanError('Pembacaan struk dihentikan.');
  };
  const [image, worker] = await Promise.all([
    createImageBitmap(photo).catch(() => {
      throw new ScanError('Foto ini tidak bisa dibuka. Gunakan gambar JPG, PNG, atau WebP.');
    }),
    loading.catch(() => {
      throw new ScanError('Pembaca struk gagal diunduh. Periksa koneksi internet Anda, lalu coba lagi.');
    }),
  ]);
  try {
    const passes: ReceiptLine[][] = [];
    for (const [i, pass] of PASSES.entries()) {
      message = i ? 'Memeriksa ulang angkanya...' : 'Membaca teks dari struk...';
      from = [0.3, 0.65, 0.85][i];
      span = [0.35, 0.2, 0.15][i];
      onProgress({ message, ratio: from });
      stopIfClosed();
      passes.push(await readPass(worker, image, { ...pass, turn }));
      if (i === 0 && legible(passes[0]) < TOO_FEW) {
        message = 'Mencari arah foto yang benar...';
        let best = Math.max(TOO_FEW, legible(passes[0]) * 2);
        for (const angle of [90, 270, 180]) {
          stopIfClosed();
          const turned = await readPass(worker, image, { ...pass, turn: angle });
          if (legible(turned) <= best) continue;
          best = legible(turned);
          turn = angle;
          passes[0] = turned;
        }
      }
      const result = parseReceipt(passes);
      if (result.sure) return result;
    }
    return parseReceipt(passes);
  } finally {
    image.close();
    report = () => {};
  }
}
