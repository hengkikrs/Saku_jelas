'use client';

import React from 'react';
import { useCapy, type Capy } from '@/lib/capy';
import type { Category } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Benda saja: tab, kategori, dan judul bagian. Satu gambar untuk semua pengguna di public/ikon/benda. */
const OBJECTS = [
  'makan', 'belanja', 'transport', 'tagihan', 'sehat', 'hiburan', 'didik', 'rumah', 'gaji', 'investasi', 'lain',
  'beranda', 'catat', 'peta', 'kamera', 'target', 'grafik', 'kartu',
  'kalender', 'jam', 'donat', 'dompet', 'tas', 'celeng', 'ombak', 'permata', 'hitung',
  'bank', 'ponsel', 'transfer',
] as const;
type ObjectIkon = (typeof OBJECTS)[number];

/** Ikon bergambar kapibara di public/ikon/l (laki-laki) dan public/ikon/p (perempuan). */
type CapyIkon = 'api' | 'cuan' | 'pin' | 'kopi' | 'foto' | 'kepala' | 'online';

export type IkonName = ObjectIkon | CapyIkon;

/* Satu gambar dan satu warna tetap per kategori di semua halaman */
const CATEGORY_STYLE: Record<Category, { color: string; icon: IkonName }> = {
  'Makanan & Minuman': { color: '#90b799', icon: 'makan' },
  'Belanja Harian': { color: '#d58064', icon: 'belanja' },
  Transportasi: { color: '#ecb955', icon: 'transport' },
  'Tagihan & Utilitas': { color: '#7fb0bd', icon: 'tagihan' },
  Kesehatan: { color: '#e79aa0', icon: 'sehat' },
  Hiburan: { color: '#a88bb5', icon: 'hiburan' },
  Pendidikan: { color: '#b48a5e', icon: 'didik' },
  'Tempat Tinggal': { color: '#4a7290', icon: 'rumah' },
  'Gaji & Usaha': { color: '#90b799', icon: 'gaji' },
  'Investasi & Bonus': { color: '#ecb955', icon: 'investasi' },
  Lainnya: { color: '#b9aa95', icon: 'lain' },
};

export function categoryStyle(category: Category) {
  return CATEGORY_STYLE[category] ?? CATEGORY_STYLE.Lainnya;
}

const isObject = (name: IkonName): name is ObjectIkon => (OBJECTS as readonly string[]).includes(name);

export const ikonSrc = (name: IkonName, capy: Capy) => `/ikon/${isObject(name) ? 'benda' : capy}/${name}.svg`;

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
