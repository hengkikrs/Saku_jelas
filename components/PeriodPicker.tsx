'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronDown } from 'lucide-react';
import { formatDateRange, getTodayDateStr, periodRange } from '@/lib/finance-utils';
import type { PeriodFilter } from '@/lib/types';
import { cn } from '@/lib/utils';
import { btnPrimary, fieldClass } from './ui';
import { useBackClose } from './use-back-close';

const PRESETS = [
  { id: '1d', label: '1 hari' },
  { id: '7d', label: '7 hari' },
  { id: '1m', label: '30 hari' },
  { id: '3m', label: '3 bulan' },
  { id: 'all', label: 'Semua waktu' },
] as const;

/** Satu tombol untuk semua pilihan waktu, termasuk tanggal yang dipilih sendiri. */
export function PeriodPicker({ value, onChange }: { value: PeriodFilter; onChange: (next: PeriodFilter) => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useBackClose(open, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (next: PeriodFilter) => {
    onChange(next);
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  };

  const label =
    typeof value === 'string'
      ? PRESETS.find((p) => p.id === value)!.label
      : // Tahun berjalan tidak perlu disebut di tombolnya
        formatDateRange(value).replace(new RegExp(` ${getTodayDateStr().slice(0, 4)}$`), '');

  return (
    <div
      ref={boxRef}
      onBlur={(e) => {
        // Pemilih tanggal bawaan HP tidak punya relatedTarget, jadi tidak ikut menutup
        if (e.relatedTarget && !boxRef.current?.contains(e.relatedTarget)) setOpen(false);
      }}
      className="relative ml-auto"
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-xl border-2 border-line-strong bg-surface py-2 pr-2.5 pl-3 font-display text-[15px] whitespace-nowrap text-ink transition-colors hover:bg-sunken"
      >
        <CalendarDays className="h-4 w-4 text-ink-3" aria-hidden="true" />
        <span className="sr-only">Rentang waktu: </span>
        {label}
        <ChevronDown className={cn('h-4 w-4 text-ink-3 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && <Choices id={id} value={value} onChoose={choose} />}
    </div>
  );
}

function Choices({ id, value, onChoose }: { id: string; value: PeriodFilter; onChoose: (next: PeriodFilter) => void }) {
  const custom = typeof value !== 'string';
  const [picking, setPicking] = useState(custom);
  const [range, setRange] = useState(() => {
    if (value !== 'all') return periodRange(value);
    const today = getTodayDateStr();
    return { from: `${today.slice(0, 8)}01`, to: today };
  });
  // Di layar pendek kolom tanggalnya bisa tertutup bilah bawah
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (picking) formRef.current?.scrollIntoView({ block: 'nearest' });
  }, [picking]);
  const rowClass = (active: boolean) =>
    cn(
      'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left font-display text-[15px]',
      active ? 'bg-sage text-on-tint' : 'text-ink hover:bg-sunken'
    );

  return (
    <div
      id={id}
      role="group"
      aria-label="Filter rentang waktu"
      className="absolute top-full right-0 z-20 mt-1.5 w-64 rounded-xl border-2 border-edge bg-surface p-1.5 shadow-card"
    >
      {PRESETS.map((p) => (
        <button key={p.id} type="button" aria-pressed={value === p.id} onClick={() => onChoose(p.id)} className={rowClass(value === p.id)}>
          {p.label}
          {value === p.id && <Check className="h-4 w-4" aria-hidden="true" />}
        </button>
      ))}
      <div className="mt-1.5 border-t-2 border-line pt-1.5">
        <button
          type="button"
          aria-pressed={custom}
          aria-expanded={picking}
          onClick={() => setPicking((v) => !v)}
          className={rowClass(custom)}
        >
          Pilih tanggal
          <ChevronDown className={cn('h-4 w-4 transition-transform', picking && 'rotate-180')} aria-hidden="true" />
        </button>
        {picking && (
          <form
            ref={formRef}
            onSubmit={(e) => {
              e.preventDefault();
              // Tanggal yang tertukar tetap dimengerti
              const [from, to] = [range.from, range.to].sort();
              onChoose({ from, to });
            }}
            className="scroll-mb-24 space-y-2 px-1.5 pt-2 pb-1.5"
          >
            {(['from', 'to'] as const).map((side) => (
              <label key={side} className="grid grid-cols-[3.75rem_minmax(0,1fr)] items-center gap-2 text-sm font-bold text-ink-2">
                {side === 'from' ? 'Dari' : 'Sampai'}
                <input
                  type="date"
                  required
                  value={range[side]}
                  onChange={(e) => setRange({ ...range, [side]: e.target.value })}
                  className={cn(fieldClass, 'px-2.5')}
                />
              </label>
            ))}
            <button type="submit" className={cn(btnPrimary, 'w-full')}>
              Terapkan
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
