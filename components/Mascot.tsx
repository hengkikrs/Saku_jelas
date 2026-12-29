import React from 'react';
import type { GoalColor } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * Kapibara CuanChill: stiker bergaris tinta cokelat dengan bingkai krem (public/stiker).
 * Ukuran asli dicantumkan supaya halaman tidak bergeser saat gambar selesai dimuat.
 */
const POSES = {
  santai: [415, 600],
  jelajah: [427, 600],
  struk: [407, 600],
  mikir: [406, 600],
  nabung: [484, 600],
  raja: [443, 600],
  investasi: [558, 600],
  bokek: [388, 600],
  target: [565, 600],
  kopi: [388, 600],
} as const;

export type MascotPose = keyof typeof POSES;

/** Beri tinggi lewat className; lebarnya mengikuti. */
export function Mascot({ pose, className }: { pose: MascotPose; className?: string }) {
  const [width, height] = POSES[pose];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- WebP kecil yang sudah dioptimalkan
    <img
      src={`/stiker/${pose}.webp`}
      width={width}
      height={height}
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

/** Kapibara bertopi dengan boba, untuk logo. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex h-14 w-14 items-end justify-center overflow-hidden rounded-full border-2 border-brand-strong bg-[#a9c8ac]',
        className
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- WebP kecil yang sudah dioptimalkan */}
      <img src="/stiker/logo.webp" width={222} height={280} alt="" draggable={false} className="h-[94%] w-auto max-w-none" />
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
