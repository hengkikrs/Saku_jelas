import { useSyncExternalStore } from 'react';

/** Kapibara yang dipakai di seluruh aplikasi: l = laki-laki bertopi, p = perempuan berpita. */
export type Capy = 'l' | 'p';

const KEY = 'cuanchill_capy';
const listeners = new Set<() => void>();
let memory: Capy | null = null;

function read(): Capy | null {
  try {
    const saved = window.localStorage.getItem(KEY);
    return saved === 'l' || saved === 'p' ? saved : memory;
  } catch {
    return memory;
  }
}

export function setCapy(next: Capy) {
  memory = next;
  try {
    window.localStorage.setItem(KEY, next);
  } catch {
    // tetap berlaku sampai halaman ditutup
  }
  for (const notify of listeners) notify();
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener('storage', notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener('storage', notify);
  };
}

/** null: belum dipilih. undefined: halaman masih disiapkan, pilihannya belum terbaca. */
export function useCapyChoice(): Capy | null | undefined {
  return useSyncExternalStore<Capy | null | undefined>(subscribe, read, () => undefined);
}

/** Versi gambar yang dipakai; undefined sebelum pilihannya terbaca supaya gambar yang salah tidak sempat muncul. */
export function useCapy(): Capy | undefined {
  const choice = useCapyChoice();
  return choice === undefined ? undefined : (choice ?? 'l');
}
