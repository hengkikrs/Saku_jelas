import React from 'react';
import { cn } from '@/lib/utils';

/**
 * Kapibara CuanChill. Satu badan dasar, propertinya berganti sesuai halaman.
 * Murni hiasan, jadi disembunyikan dari pembaca layar.
 */
export type MascotPose = 'nap' | 'write' | 'search' | 'piggy' | 'receipt' | 'thumb';

const LINE = '#4a2e1c';
const FUR = '#bd8856';
const FUR_DARK = '#99653c';
const FUR_LIGHT = '#d3a474';

const stroke = {
  stroke: LINE,
  strokeWidth: 2.4,
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
} as const;

function Head({ sleepy = false }: { sleepy?: boolean }) {
  return (
    <g {...stroke}>
      <circle cx="42" cy="21" r="7" fill={FUR_DARK} />
      <path
        d="M34 38c-1-14 9-23 24-23 9 0 15 4 23 6 12 3 18 10 18 20 0 12-8 19-20 19H56c-13 0-21-9-22-22Z"
        fill={FUR}
      />
      <path
        d="M84 22c10 3 15 10 15 19 0 12-8 19-20 19-5-11-5-29 5-38Z"
        fill={FUR_DARK}
        stroke="none"
      />
      <path
        d="M34 38c-1-14 9-23 24-23 9 0 15 4 23 6 12 3 18 10 18 20 0 12-8 19-20 19H56c-13 0-21-9-22-22Z"
        fill="none"
      />
      <circle cx="57" cy="16" r="6.5" fill={FUR} />
      <circle cx="57" cy="16.5" r="2.6" fill={FUR_DARK} stroke="none" />
      <ellipse cx="92" cy="32" rx="2.6" ry="1.8" fill={LINE} stroke="none" />
      <path d="M97 46c-4 4-9 5-14 2" fill="none" />
      {sleepy ? (
        <path d="M61 36c3 3 8 3 11 0" fill="none" />
      ) : (
        <>
          <circle cx="67" cy="35" r="3.4" fill={LINE} stroke="none" />
          <circle cx="68.3" cy="33.8" r="1.1" fill="#fff" stroke="none" />
        </>
      )}
      <ellipse cx="61" cy="46" rx="5" ry="3" fill="#e08a6d" opacity="0.55" stroke="none" />
    </g>
  );
}

function SittingBody() {
  return (
    <g {...stroke}>
      <path
        d="M22 116C10 92 16 62 38 52c20-9 42 2 49 24 5 16 5 30 1 40Z"
        fill={FUR}
      />
      <path d="M52 116c-3-16 4-36 20-42 8 6 14 20 13 42Z" fill={FUR_LIGHT} stroke="none" />
      <path d="M26 116c-6-12 0-26 14-26 12 0 19 10 17 26Z" fill={FUR} />
      <path d="M44 116c0-5 5-8 12-8s12 3 12 8Z" fill={FUR_DARK} />
    </g>
  );
}

function Arm({ d }: { d: string }) {
  return (
    <>
      <path d={d} fill="none" stroke={LINE} strokeWidth="14.5" strokeLinecap="round" />
      <path d={d} fill="none" stroke={FUR} strokeWidth="10" strokeLinecap="round" />
    </>
  );
}

export function PiggyArt({ color = '#eb9b8d' }: { color?: string }) {
  return (
    <g {...stroke}>
      <path d="M14 58v11h9v-8M44 60v9h9V56" fill={color} />
      <path d="M8 42c0-14 12-22 27-22 6 0 11 1 15 4l8-4v11c3 3 4 5 5 8h5v12h-7c-5 8-13 12-26 12C19 63 8 55 8 42Z" fill={color} />
      <path d="M8 40c-5 0-6-6-2-7" fill="none" />
      <path d="M26 27c5-2 11-2 16 0" fill="none" strokeWidth="3.4" />
      <circle cx="51" cy="38" r="2.5" fill={LINE} stroke="none" />
      <path d="M61 43v4" fill="none" />
    </g>
  );
}

function Props({ pose }: { pose: Exclude<MascotPose, 'nap'> }) {
  switch (pose) {
    case 'write':
      return (
        <>
          <g {...stroke}>
            <path d="M58 104 92 96l34 8v14l-34-6-34 6Z" fill="#fffaf0" />
            <path d="M92 96v16M66 107l19-4M99 103l19 4" fill="none" strokeWidth="1.8" />
          </g>
          <Arm d="M66 74c10 2 18 6 26 12" />
          <path d="m92 98 4-3 16-25-6-4-16 26Z" fill="#f0bd5e" {...stroke} />
        </>
      );
    case 'search':
      return (
        <>
          <g {...stroke}>
            <path d="m96 84-6 18" fill="none" strokeWidth="7" />
            <circle cx="103" cy="64" r="19" fill="#d6e8ec" fillOpacity="0.88" strokeWidth="5" />
            <circle cx="103" cy="64" r="19" fill="none" stroke="#8a99a3" strokeWidth="2" />
            <path d="M93 60c2-5 6-8 11-8" fill="none" stroke="#fff" strokeWidth="3" />
          </g>
          <Arm d="M64 78c8 10 16 14 26 16" />
        </>
      );
    case 'piggy':
      return (
        <>
          <g transform="translate(72 60) scale(.78)">
            <PiggyArt />
          </g>
          <Arm d="M64 76c10 0 16 0 25-3" />
          <g {...stroke}>
            <circle cx="107" cy="61" r="8" fill="#f0bd5e" />
            <path d="M107 57v8" fill="none" strokeWidth="2" />
          </g>
        </>
      );
    case 'receipt':
      return (
        <>
          <g {...stroke}>
            <path d="M80 60h36v52l-6-4-6 4-6-4-6 4-6-4-6 4Z" fill="#fffaf0" />
            <path d="M87 70h22M87 78h14M87 86h18" fill="none" strokeWidth="1.8" />
            <path d="M98 97h11" fill="none" stroke="#c85a3f" strokeWidth="3.4" />
          </g>
          <Arm d="M62 78c7 7 13 9 20 9" />
        </>
      );
    case 'thumb':
      return (
        <>
          <Arm d="M66 80c10 6 18 4 26-4" />
          <g {...stroke}>
            <path d="M89 68c0-5 3-9 5-14 5-1 7 3 5 10h9c4 0 5 5 2 7 2 3 1 6-2 7 1 3-1 5-4 5h-9c-4 0-6-3-6-7Z" fill={FUR} />
          </g>
        </>
      );
  }
}

export function Mascot({ pose, className }: { pose: MascotPose; className?: string }) {
  if (pose === 'nap') {
    return (
      <svg viewBox="0 0 168 108" className={cn('h-24 w-auto', className)} aria-hidden="true">
        <ellipse cx="84" cy="103" rx="62" ry="4" fill={LINE} opacity="0.12" />
        <g {...stroke}>
          <circle cx="46" cy="92" r="8.5" fill="#f0bd5e" />
          <circle cx="122" cy="92" r="8.5" fill="#f0bd5e" />
          <circle cx="46" cy="92" r="2" fill={LINE} />
          <circle cx="122" cy="92" r="2" fill={LINE} />
          <path d="M8 70c4 8 10 11 20 11h112c10 0 16-3 20-11" fill="none" strokeWidth="9" />
          <path d="M8 70c4 8 10 11 20 11h112c10 0 16-3 20-11" fill="none" stroke="#365872" strokeWidth="4.6" />
          <path d="M20 76c-6-24 12-44 44-44 26 0 44 12 46 44Z" fill={FUR} />
          <path d="M26 76c-2-13 6-22 18-22s19 9 18 22Z" fill={FUR} />
          <path d="M40 76c0-5 4-7 10-7s11 2 11 7Z" fill={FUR_DARK} />
        </g>
        <g transform="translate(48 15)">
          <Head sleepy />
        </g>
        <path d="M100 76c0-5 5-7 11-7s11 2 11 7Z" fill={FUR_DARK} {...stroke} />
        <g fill="none" stroke="var(--ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M138 24h8l-8 9h8" />
          <path d="M150 7h10l-10 11h10" />
        </g>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 132 120" className={cn('h-20 w-auto', className)} aria-hidden="true">
      <SittingBody />
      <Head sleepy={pose === 'thumb' || pose === 'piggy'} />
      <Props pose={pose} />
    </svg>
  );
}

/** Kapibara bertopi dengan es kopi, untuk logo. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 80 80" className={cn('h-14 w-14', className)} aria-hidden="true">
      <defs>
        <clipPath id="logo-clip">
          <circle cx="40" cy="40" r="38" />
        </clipPath>
      </defs>
      <circle cx="40" cy="40" r="38" fill="#8db596" />
      <g clipPath="url(#logo-clip)">
        <g transform="translate(-8 14) scale(.72)">
          <path d="M20 116C10 82 20 52 48 50c24 0 38 24 38 66Z" fill={FUR} {...stroke} />
          <Head sleepy />
          <path d="M31 27C32 10 46 3 60 6c12 3 18 9 19 17-14-5-33-5-48 4Z" fill="#365872" {...stroke} />
          <path d="M34 26c-9-1-16 2-18 7 7 2 14 0 20-3Z" fill="#2a475e" {...stroke} />
          <g {...stroke}>
            <path d="M81 59h22l-3 27H84Z" fill="#fffaf0" />
            <path d="M83 70h18l-2 16H85Z" fill="#99653c" stroke="none" />
            <path d="M81 59h22l-3 27H84Z" fill="none" />
            <path d="m93 59 3-14" fill="none" stroke="#c85a3f" strokeWidth="3" />
          </g>
          <Arm d="M56 82c9 2 17 1 26-3" />
        </g>
      </g>
      <circle cx="40" cy="40" r="38" fill="none" stroke="#2a475e" strokeWidth="2.5" />
    </svg>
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
