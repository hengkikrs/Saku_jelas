'use client';

import React, { useEffect, useState } from 'react';

/**
 * Memuat komponen saat pertama ditampilkan. Bedanya dengan `next/dynamic`: unduhan yang gagal
 * hanya mengganti bagian ini, bukan mematikan seisi halaman beserta form yang sedang diisi.
 */
export function lazyPart<P extends object>(
  load: () => Promise<{ default: React.ComponentType<P> }>,
  { waiting, failed }: { waiting: React.ReactNode; failed: React.ReactNode }
) {
  let loaded: React.ComponentType<P> | null = null;
  return function LazyPart(props: P) {
    const [part, setPart] = useState(() => loaded);
    const [broken, setBroken] = useState(false);
    useEffect(() => {
      if (part) return;
      let live = true;
      load().then(
        (module) => {
          loaded = module.default;
          if (live) setPart(() => module.default);
        },
        () => {
          if (live) setBroken(true);
        }
      );
      return () => {
        live = false;
      };
    }, [part]);
    if (part) return React.createElement(part, props);
    return broken ? failed : waiting;
  };
}
