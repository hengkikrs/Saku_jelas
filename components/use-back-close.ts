import { useEffect, useRef } from 'react';
import { createBackStack } from '@/lib/back';

let stack: ReturnType<typeof createBackStack> | null = null;
const backStack = () =>
  (stack ??= createBackStack({
    history: window.history,
    addEventListener: (type, listener, capture) => window.addEventListener(type, listener as EventListener, capture),
    later: (job) => void window.setTimeout(job, 0),
  }));

/** Selama `open`, tombol Kembali memanggil `close` alih-alih meninggalkan aplikasi. Yang terakhir terbuka ditutup dulu. */
export function useBackClose(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => (open ? backStack().open(() => closeRef.current()) : undefined), [open]);
}
