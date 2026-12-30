'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, Loader2, Search } from 'lucide-react';
import type { GeoPoint } from '@/lib/geo';
import { googleMapsSearch, suggestPlaces, searchPlaces, warmPlaces, type PlaceHit } from '@/lib/place-search';
import { BLUEPRINT_LIMITS } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Ikon } from './Ikon';
import { fieldClass, labelClass } from './ui';

interface PlaceSearchProps {
  value: string;
  onChange: (text: string) => void;
  onChoose: (hit: PlaceHit) => void;
  /** Mengembalikan true bila tempelannya sudah ditangani, misalnya koordinat */
  onPasteText: (text: string) => boolean;
  onLeave: () => void;
  /** Isian otomatis diblok saat disentuh supaya bisa langsung diganti */
  automatic: boolean;
  near: GeoPoint;
  own: PlaceHit[];
  error: string | null;
}

/** Kolom nama tempat dengan saran. Yang diketik tetap tersimpan walau tidak ada saran yang dipilih. */
export function PlaceSearch({
  value,
  onChange,
  onChoose,
  onPasteText,
  onLeave,
  automatic,
  near,
  own,
  error,
}: PlaceSearchProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [active, setActive] = useState(-1);
  /** Hasil dari pencarian lengkap, bukan saran saat mengetik */
  const [searched, setSearched] = useState<'no' | 'busy' | 'done' | 'failed'>('no');
  const request = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const boxRef = useRef<HTMLDivElement>(null);
  const text = value.trim();

  const stop = () => {
    clearTimeout(timer.current);
    request.current?.abort();
    request.current = new AbortController();
    return request.current.signal;
  };
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      request.current?.abort();
    },
    []
  );

  const type = (next: string) => {
    onChange(next);
    const signal = stop();
    setActive(-1);
    setSearched('no');
    if (next.trim().length < 3) {
      setHits([]);
      return setOpen(false);
    }
    timer.current = setTimeout(async () => {
      const found = await suggestPlaces(next, near, own).catch(() => []);
      if (signal.aborted) return;
      setHits(found);
      setOpen(true);
    }, 120);
  };

  const search = async () => {
    if (text.length < 3 || searched === 'busy') return;
    const signal = stop();
    setActive(-1);
    setHits([]);
    setSearched('busy');
    setOpen(true);
    const found = await searchPlaces(text, near, signal).catch(() => null);
    if (signal.aborted) return;
    setHits(found ?? []);
    setSearched(found ? 'done' : 'failed');
  };

  const choose = (hit: PlaceHit) => {
    stop();
    setOpen(false);
    setHits([]);
    onChoose(hit);
  };

  // Baris terakhir menjalankan pencarian lengkap
  const canSearch = searched === 'no' && text.length >= 3;
  const count = hits.length + (canSearch ? 1 : 0);
  const pick = (at: number) => (hits[at] ? choose(hits[at]) : void search());

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (open && searched !== 'busy' && count) pick(Math.max(0, active));
      else void search();
    } else if (e.key === 'Escape' && open) {
      // Formulirnya sendiri tidak ikut tertutup
      e.preventDefault();
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      stop();
      setOpen(false);
    } else if (open && count && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setActive((at) => (e.key === 'ArrowDown' ? (at + 1) % count : at <= 0 ? count - 1 : at - 1));
    }
  };

  const note =
    searched === 'busy'
      ? 'Mencari...'
      : searched === 'failed'
        ? 'Pencarian sedang tidak bisa dihubungi. Coba lagi, atau tandai tempatnya di peta.'
        : searched === 'done' && !hits.length
          ? 'Tidak ketemu. Nama yang Anda ketik tetap tersimpan, dan titiknya bisa ditandai di peta.'
          : null;

  const optionClass = (at: number) =>
    cn(
      'flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left hover:bg-sunken',
      active === at && 'bg-sunken-strong'
    );

  return (
    <div
      ref={boxRef}
      className="relative"
      onBlur={(e) => {
        if (boxRef.current?.contains(e.relatedTarget)) return;
        // Pencarian yang ditinggalkan tidak boleh membuka daftar lagi
        stop();
        setOpen(false);
        onLeave();
      }}
    >
      <label htmlFor={`${id}-nama`} className={labelClass}>
        Nama tempat
      </label>
      <div className="flex gap-2">
        <input
          id={`${id}-nama`}
          data-field="location"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-saran`}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
          aria-invalid={error !== null}
          aria-describedby={error ? `${id}-salah` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={BLUEPRINT_LIMITS.locationMax}
          value={value}
          onFocus={(e) => {
            warmPlaces();
            if (automatic) e.currentTarget.select();
          }}
          onChange={(e) => type(e.target.value)}
          onPaste={(e) => {
            if (onPasteText(e.clipboardData.getData('text'))) e.preventDefault();
          }}
          onKeyDown={onKeyDown}
          placeholder="Ketik nama, misal: Monas"
          className={cn(fieldClass, 'min-w-0 flex-1')}
        />
        <button
          type="button"
          aria-label="Cari tempat ini"
          title="Cari tempat ini"
          // Dari papan ketik cukup Enter
          tabIndex={-1}
          disabled={text.length < 3}
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            // Fokus harus di sini supaya daftarnya tertutup saat pengguna beralih ke kolom lain
            if (!boxRef.current?.contains(document.activeElement)) e.currentTarget.focus();
            void search();
          }}
          className="inline-flex w-11 shrink-0 items-center justify-center rounded-xl border-2 border-line-strong bg-surface text-ink hover:bg-sunken disabled:opacity-50"
        >
          {searched === 'busy' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Search className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
      {error && (
        <p id={`${id}-salah`} role="alert" className="mt-1.5 text-sm text-out">
          {error}
        </p>
      )}
      <p className="sr-only" role="status">
        {open ? note ?? `${hits.length} saran tempat` : ''}
      </p>
      {open && (
        <div
          // Fokus tetap di kolomnya supaya daftar tidak tertutup sebelum terpilih
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border-2 border-edge bg-surface shadow-card"
        >
          <ul id={`${id}-saran`} role="listbox" aria-label="Saran tempat" className="max-h-72 overflow-y-auto">
            {hits.map((hit, at) => (
              <li
                key={`${hit.name}-${hit.point.lat}-${hit.point.lng}`}
                id={`${id}-${at}`}
                role="option"
                aria-selected={active === at}
                onClick={() => choose(hit)}
                className={optionClass(at)}
              >
                <Ikon name="pin" className="-my-1 h-8 w-8 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold text-ink">{hit.name}</span>
                  <span className="block truncate text-xs text-ink-3">
                    {[hit.own ? 'Pernah dicatat' : '', hit.area].filter(Boolean).join(', ')}
                  </span>
                </span>
              </li>
            ))}
            {canSearch && (
              <li
                id={`${id}-${hits.length}`}
                role="option"
                aria-selected={active === hits.length}
                onClick={() => void search()}
                className={cn(optionClass(hits.length), hits.length > 0 && 'border-t border-line')}
              >
                <Search className="mx-2 h-4 w-4 shrink-0 text-ink-2" aria-hidden="true" />
                <span className="min-w-0 truncate text-sm font-bold text-brand-ink">
                  {hits.length ? 'Bukan ini? Cari lebih lengkap' : `Cari "${text}"`}
                </span>
              </li>
            )}
          </ul>
          {note && <p className="px-3 py-2.5 text-sm text-ink-2">{note}</p>}
          <a
            href={googleMapsSearch(text)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 border-t border-line px-3 py-2 text-left hover:bg-sunken"
          >
            <ExternalLink className="mx-2 h-4 w-4 shrink-0 text-ink-2" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-sm font-bold text-brand-ink">Cari di Google Maps</span>
              <span className="block text-xs text-ink-3">Salin tautan tempatnya, lalu tempel di kolom ini.</span>
            </span>
          </a>
          <p className="border-t border-line bg-sunken/60 px-3 py-1.5 text-xs text-ink-3">
            Data tempat dari Overture Maps dan OpenStreetMap
          </p>
        </div>
      )}
    </div>
  );
}
