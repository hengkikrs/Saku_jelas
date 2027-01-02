/* ---------- Tombol Kembali ----------
 * Aplikasi ini satu halaman, jadi tanpa penanganan tombol Kembali langsung menutupnya beserta form yang sedang
 * diisi. Selama ada form, dialog, atau menu yang terbuka, riwayat browser diberi langkah cadangan di alamat yang
 * sama; Kembali menghabiskan langkah itu dan menutup lapisan teratas.
 */

/** Bagian `window` yang dipakai, supaya bisa diuji tanpa browser */
export interface BackHost {
  history: Pick<History, 'state' | 'pushState' | 'go' | 'scrollRestoration'>;
  addEventListener: (type: 'popstate' | 'click', listener: (e: { state?: unknown }) => void, capture?: boolean) => void;
  later: (job: () => void) => void;
}

/**
 * Chrome melewati langkah yang ditambahkan tanpa sentuhan pengguna. Form yang sudah diisi butuh dua kali Kembali
 * beruntun (munculkan pertanyaan, lalu tutup pertanyaannya), jadi keduanya disiapkan sejak form dibuka.
 */
const STEPS = 2;
const KEY = 'cuanchillLangkah';

const levelOf = (state: unknown): number => {
  const level = (state as Record<string, unknown> | null | undefined)?.[KEY];
  return typeof level === 'number' ? level : 0;
};

export function createBackStack({ history, addEventListener, later }: BackHost) {
  const layers: { close: () => void }[] = [];
  let level = levelOf(history.state);
  /** Sedang membuang langkah cadangan; `popstate` berikutnya bukan dari pengguna */
  let unwinding = false;
  let queued = false;

  const fill = () => {
    // Langkah cadangan tidak boleh menggulir halaman di belakangnya saat dibuang
    if (level === 0) history.scrollRestoration = 'manual';
    while (level < STEPS) history.pushState({ [KEY]: ++level }, '');
  };
  const settle = () => {
    queued = false;
    if (unwinding) return;
    if (layers.length > 0) {
      if (level === 0) fill();
    } else if (level > 0) {
      unwinding = true;
      history.go(-level);
    } else {
      history.scrollRestoration = 'auto';
    }
  };
  /** Ditunda sebentar: satu lapisan sering diganti lapisan lain pada saat yang sama. */
  const settleSoon = () => {
    if (!queued) later(settle);
    queued = true;
  };

  addEventListener('popstate', (e) => {
    const before = level;
    level = levelOf(e.state);
    if (!unwinding && level < before) layers.at(-1)?.close();
    unwinding = false;
    settleSoon();
  });
  // Sentuhan membuat langkah baru dihitung lagi oleh Chrome, jadi cadangannya dipenuhi kembali
  addEventListener('click', () => void (layers.length > 0 && !unwinding && fill()), true);
  // Halaman dimuat ulang saat masih ada langkah cadangan
  if (level > 0) settleSoon();

  return {
    /** Mendaftarkan lapisan yang baru terbuka. Hasilnya dipanggil saat lapisan itu hilang. */
    open(close: () => void): () => void {
      const layer = { close };
      layers.push(layer);
      settleSoon();
      return () => {
        layers.splice(layers.indexOf(layer), 1);
        settleSoon();
      };
    },
  };
}
