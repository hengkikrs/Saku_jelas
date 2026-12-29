/** Suara "yeay" setelah data tercatat. Dipakai lewat WebAudio agar tetap berbunyi di iOS. */
const MUTE_KEY = 'cuanchill_muted';

let context: AudioContext | null = null;
let clip: Promise<AudioBuffer | null> | null = null;

export function isMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean) {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // pilihan hanya berlaku sampai halaman ditutup
  }
}

/**
 * Harus dipanggil langsung dari ketukan pengguna (tombol simpan). Browser hanya
 * mengizinkan suara yang dibuka saat itu, sedangkan menyimpan ke cloud bisa makan waktu.
 */
export function primeCheer() {
  if (isMuted() || typeof AudioContext === 'undefined') return;
  try {
    context ??= new AudioContext();
    void context.resume();
    const ctx = context;
    clip ??= fetch('/sounds/yeay.mp3')
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(String(res.status)))))
      .then((data) => ctx.decodeAudioData(data))
      .catch(() => {
        clip = null;
        return null;
      });
  } catch {
    context = null;
  }
}

export async function playCheer() {
  if (isMuted() || !context || !clip) return;
  const buffer = await clip;
  if (!buffer || !context) return;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
}
