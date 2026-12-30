'use client';

import React from 'react';
import { useCapy, type Capy } from '@/lib/capy';
import { cn } from '@/lib/utils';

/** Tempat di peta yang juga bisa dipilih sebagai ikon kategori, di public/ikon/tempat. */
const PLACES = ['kafe', 'mie', 'taman', 'bensin', 'kereta', 'hotel', 'bioskop', 'kampus'] as const;

/** Benda saja: tab, kategori, dan judul bagian. Satu gambar untuk semua pengguna di public/ikon/benda. */
const OBJECTS = [
  'makan', 'belanja', 'transport', 'tagihan', 'sehat', 'hiburan', 'didik', 'rumah', 'gaji', 'investasi', 'lain',
  'beranda', 'catat', 'peta', 'kamera', 'target', 'grafik', 'kartu',
  'kalender', 'jam', 'donat', 'dompet', 'tas', 'celeng', 'ombak', 'permata', 'hitung',
  'bank', 'ponsel', 'transfer',
  'baju', 'botol', 'dumbel', 'gunting', 'hati', 'kado', 'mobil', 'paw', 'pesawat', 'servis', 'wifi',
  ...PLACES,
] as const;
type ObjectIkon = (typeof OBJECTS)[number];

/** Ikon bergambar kapibara di public/ikon/l (laki-laki) dan public/ikon/p (perempuan). */
type CapyIkon = 'api' | 'cuan' | 'pin' | 'kopi' | 'foto' | 'kepala' | 'online';

export type IkonName = ObjectIkon | CapyIkon;

const isObject = (name: IkonName): name is ObjectIkon => (OBJECTS as readonly string[]).includes(name);

const folder = (name: IkonName, capy: Capy) =>
  (PLACES as readonly string[]).includes(name) ? 'tempat' : isObject(name) ? 'benda' : capy;

export const ikonSrc = (name: IkonName, capy: Capy) => `/ikon/${folder(name, capy)}/${name}.svg`;

/** Gambar hiasan: teks di sebelahnya yang dibacakan pembaca layar. Ukuran lewat className. */
export function Ikon({ name, className }: { name: IkonName; className?: string }) {
  const capy = useCapy();
  return (
    // eslint-disable-next-line @next/next/no-img-element -- SVG kecil statis
    <img
      src={isObject(name) ? ikonSrc(name, 'l') : capy && ikonSrc(name, capy)}
      width={40}
      height={40}
      alt=""
      draggable={false}
      className={cn('h-7 w-7 shrink-0', className)}
    />
  );
}

/** Ikon di belakang judul, sebesar tinggi barisnya. */
export function TitleIkon({ name }: { name: IkonName }) {
  return <Ikon name={name} className="ml-1.5 inline-block h-[1.6em] w-[1.6em] -my-[0.4em] align-middle" />;
}
