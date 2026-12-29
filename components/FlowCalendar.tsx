'use client';

import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DAY_LABELS, formatDateId, formatRupiah, getCurrentMonthKey, getTodayDateStr } from '@/lib/finance-utils';
import { computeMonthCalendar, shiftMonth } from '@/lib/insights';
import type { TransactionItem } from '@/lib/types';
import { Card, Emoji, IconButton, Pill, SectionHeading, TransactionRow, heatClass, HeatLegend } from './ui';

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const compact = (value: number) => formatRupiah(value, true).replace('Rp ', '');

/** Kalender bulanan: warna untuk besar pengeluaran, titik hijau untuk hari ada pemasukan. */
export function FlowCalendar({ transactions }: { transactions: TransactionItem[] }) {
  const thisMonth = getCurrentMonthKey();
  const today = getTodayDateStr();
  const [month, setMonth] = useState(thisMonth);
  const [selected, setSelected] = useState<string | null>(null);

  const calendar = useMemo(() => computeMonthCalendar(transactions, month), [transactions, month]);
  const dayTx = useMemo(
    () => (selected ? transactions.filter((t) => t.date === selected) : []),
    [transactions, selected]
  );
  const [year, monthNo] = month.split('-').map(Number);
  const go = (offset: number) => {
    setMonth(shiftMonth(month, offset));
    setSelected(null);
  };

  return (
    <Card className="p-4 sm:p-6">
      <SectionHeading
        title={<>Kalender uang<Emoji>🗓️</Emoji></>}
        description="Pilih tanggal untuk melihat isinya."
        action={
          <div className="flex items-center gap-1">
            <IconButton aria-label="Bulan sebelumnya" onClick={() => go(-1)}>
              <ChevronLeft className="h-5 w-5" />
            </IconButton>
            <span className="min-w-36 text-center font-display text-base font-medium text-ink" aria-live="polite">
              {MONTHS[monthNo - 1]} {year}
            </span>
            <IconButton aria-label="Bulan berikutnya" disabled={month >= thisMonth} onClick={() => go(1)} className="disabled:opacity-30">
              <ChevronRight className="h-5 w-5" />
            </IconButton>
          </div>
        }
      />

      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <Pill tone="in">Masuk {formatRupiah(calendar.income)}</Pill>
        <Pill tone="out">Keluar {formatRupiah(calendar.expense)}</Pill>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1 sm:gap-2">
        {DAY_LABELS.map((d) => (
          <div key={d} className="pb-0.5 text-center text-xs font-bold text-ink-3">{d}</div>
        ))}
        {Array.from({ length: calendar.leading }, (_, i) => (
          <div key={`kosong-${i}`} />
        ))}
        {calendar.days.map((d) => {
          const active = selected === d.date;
          return (
            <button
              key={d.date}
              type="button"
              disabled={d.count === 0}
              aria-pressed={active}
              aria-label={`${formatDateId(d.date, 'long')}: masuk ${formatRupiah(d.income)}, keluar ${formatRupiah(d.expense)}`}
              title={d.count ? `Masuk ${formatRupiah(d.income)}, keluar ${formatRupiah(d.expense)}` : undefined}
              onClick={() => setSelected(active ? null : d.date)}
              className={`relative flex h-14 min-w-0 flex-col items-center rounded-lg px-0.5 pt-1 text-center tabular-nums disabled:cursor-default sm:h-[74px] sm:items-start sm:rounded-xl sm:px-2 sm:pt-1.5 sm:text-left ${heatClass(
                calendar.maxExpense > 0 ? Math.sqrt(d.expense / calendar.maxExpense) : 0
              )} ${active ? 'ring-3 ring-brand-ink' : d.date === today ? 'ring-2 ring-edge' : ''}`}
            >
              <span className="text-xs font-bold sm:text-sm">{d.day}</span>
              {d.expense > 0 && (
                <span className="mt-0.5 max-w-full text-[10px] leading-tight font-semibold sm:text-[13px]">
                  <span className="hidden sm:inline">- </span>{compact(d.expense)}
                </span>
              )}
              {d.income > 0 && (
                <span className="mt-auto mb-1 max-w-full rounded-full bg-[#2a7148] px-0.5 text-[9px] min-[400px]:px-1 leading-[1.5] font-bold text-white sm:px-1.5 sm:text-xs">
                  <span className="max-[400px]:hidden">+</span>
                  {compact(d.income)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="rounded-full bg-[#2a7148] px-1.5 font-bold text-white" aria-hidden="true">+</span>
          Hari ada uang masuk
        </span>
        <HeatLegend from="Hemat" to="Boros" />
      </div>

      {selected && (
        <div className="-mx-4 mt-5 border-t-2 border-line sm:-mx-6">
          <h3 className="px-4 pt-4 pb-2 text-base font-semibold text-ink sm:px-6">{formatDateId(selected, 'long')}</h3>
          <ul className="divide-y divide-line">
            {dayTx.map((t) => (
              <TransactionRow key={t.id} tx={t} showDate={false} />
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
