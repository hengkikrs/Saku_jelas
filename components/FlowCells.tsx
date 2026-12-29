'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { DAY_LABELS, formatDateId, formatRupiah } from '@/lib/finance-utils';
import type { FlowDay, FlowWeek } from '@/lib/insights';
import type { TransactionType } from '@/lib/types';
import { cn } from '@/lib/utils';
import { levelClass } from './ui';

export const compactRupiah = (value: number) => formatRupiah(value, true).replace('Rp ', '');

/** Kolom pertama yang tetap terlihat saat tabel digeser ke samping. */
export const frozenColumn =
  'sticky left-0 z-10 bg-surface after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-2 after:bg-linear-to-r after:from-surface after:to-transparent';

const SIGN: Record<TransactionType, string> = { income: '+', expense: '-' };

function DayCell({ day, types, onOpen }: { day: FlowDay; types: readonly TransactionType[]; onOpen: () => void }) {
  const parts = types
    .map((type) => ({ type, amount: day[type], level: type === 'income' ? day.incomeLevel : day.expenseLevel }))
    .filter((p) => p.amount > 0);
  const summary =
    parts.map((p) => `${p.type === 'income' ? 'masuk' : 'keluar'} ${formatRupiah(p.amount)}`).join(', ') ||
    'tidak ada transaksi';
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`${formatDateId(day.date, 'long')}: ${summary}`}
      aria-label={`${formatDateId(day.date, 'long')}, ${summary}`}
      className="relative flex h-11 w-full flex-col overflow-hidden rounded-lg text-xs font-bold tabular-nums hover:ring-2 hover:ring-brand-ink"
    >
      {(parts.length > 0 ? parts : [null]).map((part, i) => (
        <span
          key={part?.type ?? 'kosong'}
          className={cn(
            'flex w-full flex-1 items-center justify-between px-1.5 leading-none',
            levelClass(part?.level ?? 0, part?.type ?? 'expense')
          )}
        >
          <span>{i === 0 && day.day}</span>
          {part && <span className="text-sm leading-none">{SIGN[part.type]}</span>}
        </span>
      ))}
    </button>
  );
}

/** Kalender 12 minggu: hari di kolom beku, minggu ke samping, nama bulan di atasnya. */
export function FlowWeeks({
  weeks,
  types,
  onOpenDay,
}: {
  weeks: FlowWeek[];
  types: readonly TransactionType[];
  onOpenDay: (date: string) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  // Di ponsel, mulai dari minggu terbaru di ujung kanan
  useEffect(() => {
    const box = scrollRef.current;
    if (box) box.scrollLeft = box.scrollWidth;
  }, []);

  const months = useMemo(() => {
    const groups: { label: string; span: number }[] = [];
    for (const week of weeks) {
      if (week.month) groups.push({ label: week.month, span: 1 });
      else groups[groups.length - 1].span += 1;
    }
    return groups;
  }, [weeks]);

  return (
    <div ref={scrollRef} className="overflow-x-auto pb-2">
      <div
        className="grid gap-1.5"
        style={{
          gridTemplateColumns: `2.75rem repeat(${weeks.length}, minmax(0, 1fr))`,
          // Lebar wadah harus selebar isinya, kalau tidak kolom hari ikut tergeser keluar
          minWidth: 44 + weeks.length * 50,
        }}
      >
        <div className={frozenColumn} />
        {months.map((m, i) => (
          <div
            key={`${m.label}-${i}`}
            style={{ gridColumn: `span ${m.span}` }}
            className="truncate rounded-md bg-sunken-strong px-1.5 py-1 text-center font-display text-sm font-medium text-ink"
          >
            {/* Bulan yang baru mulai hanya selebar satu kolom, jadi tahunnya tidak muat */}
            {m.span === 1 ? m.label.split(' ')[0] : m.label}
          </div>
        ))}
        {DAY_LABELS.map((label, dayIndex) => (
          <React.Fragment key={label}>
            <div className={cn(frozenColumn, 'flex items-center text-sm font-bold text-ink-2')}>{label}</div>
            {weeks.map((week) => {
              const day = week.days[dayIndex];
              return day ? (
                <DayCell key={week.start} day={day} types={types} onOpen={() => onOpenDay(day.date)} />
              ) : (
                <div key={week.start} />
              );
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}
