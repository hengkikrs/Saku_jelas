'use client';

import React from 'react';
import { useCapy, type Capy } from '@/lib/capy';
import type { GoalColor } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * Kapibara CuanChill: stiker bergaris tinta cokelat dengan bingkai krem, versi laki-laki
 * bertopi (public/stiker/l) dan perempuan berpita (public/stiker/p). Lebar asli pada tinggi
 * 600 dicantumkan supaya halaman tidak bergeser saat gambar selesai dimuat.
 */
const POSES = {
  santai: { l: 415, p: 442 },
  jelajah: { l: 427, p: 427 },
  struk: { l: 407, p: 435 },
  mikir: { l: 374, p: 400 },
  nabung: { l: 445, p: 478 },
  raja: { l: 443, p: 443 },
  investasi: { l: 529, p: 552 },
  bokek: { l: 375, p: 402 },
  sedih: { l: 443, p: 443 },
  waspada: { l: 484, p: 518 },
  senang: { l: 542, p: 555 },
} as const;

export type MascotPose = keyof typeof POSES;

/** Beri tinggi lewat className; lebarnya mengikuti. `capy` dipakai saat memilih kapibara. */
export function Mascot({ pose, capy, className }: { pose: MascotPose; capy?: Capy; className?: string }) {
  const chosen = useCapy();
  const who = capy ?? chosen;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- WebP kecil yang sudah dioptimalkan
    <img
      src={who && `/stiker/${who}/${pose}.webp`}
      width={POSES[pose][who ?? 'l']}
      height={600}
      alt=""
      draggable={false}
      className={cn('mascot w-auto max-w-none', className)}
    />
  );
}

/** Stiker celengan untuk kantong tabungan, satu warna per kantong. */
export function PiggyBank({ color, className }: { color: GoalColor; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- WebP kecil yang sudah dioptimalkan
    <img
      src={`/stiker/pig-${color}.webp`}
      width={242}
      height={280}
      alt=""
      loading="lazy"
      draggable={false}
      className={cn('w-auto', className)}
    />
  );
}

/** Kapibara dengan boba, untuk logo. */
export function LogoMark({ className }: { className?: string }) {
  const capy = useCapy();
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex h-14 w-14 items-end justify-center overflow-hidden rounded-full border-2 border-brand-strong bg-[#a9c8ac]',
        className
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- WebP kecil yang sudah dioptimalkan */}
      <img src={capy && `/stiker/${capy}/logo.webp`} width={capy === 'p' ? 246 : 222} height={280} alt="" draggable={false} className="h-[94%] w-auto max-w-none" />
    </span>
  );
}

/** Coretan tipis di tepi halaman, hanya di layar lebar. */
export function Doodles() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 hidden overflow-hidden text-edge/60 min-[1420px]:block"
    >
      <svg viewBox="0 0 48 48" className="absolute top-[22%] left-6 h-12 w-12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 8c1 11 5 15 16 16-11 1-15 5-16 16-1-11-5-15-16-16 11-1 15-5 16-16Z" />
      </svg>
      <svg viewBox="0 0 48 48" className="absolute top-[72%] left-5 h-14 w-14 -rotate-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 20h25v15a6 6 0 0 1-6 6H15a6 6 0 0 1-6-6ZM34 24h4a5 5 0 0 1 0 10h-4M16 14c-3-3 3-5 0-9M25 14c-3-3 3-5 0-9" />
      </svg>
      <svg viewBox="0 0 48 48" className="absolute top-[34%] right-5 h-14 w-14 rotate-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="24" cy="24" r="16" />
        <path d="M24 15v18M29 19c-2-3-10-3-10 1s10 3 10 7-8 4-10 1" />
      </svg>
      <svg viewBox="0 0 48 48" className="absolute top-[78%] right-7 h-10 w-10 rotate-12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round">
        <path d="m24 6 5.5 11.5L42 19l-9 8.7L35.2 41 24 34.6 12.800 41 15 27.7 6 19l12.5-1.5Z" />
      </svg>
    </div>
  );
}
