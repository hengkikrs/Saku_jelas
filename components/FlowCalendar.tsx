'use client';

import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DAY_LABELS, formatDateId, formatRupiah, getCurrentMonthKey, getTodayDateStr } from '@/lib/finance-utils';
import { computeMonthCalendar, shiftMonth } from '@/lib/insights';
import type { TransactionItem } from '@/lib/types';
import { compactRupiah } from './FlowCells';
import { TitleIkon } from './Ikon';
import { Card, IconButton, Pill, SectionHeading, heatClass, HeatLegend } from './ui';

const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

/**
 * Kalender bulanan. Uang masuk (hijau) dan keluar (merah) masing-masing punya kotak
 * dan skala sendiri, jadi gaji tidak tertutup warna belanja di hari yang sama.
 */
export function FlowCalendar({
  transactions,
  onOpenDay,
}: {
  transactions: TransactionItem[];
  onOpenDay: (date: string) => void;
}) {
  const thisMonth = getCurrentMonthKey();
  const today = getTodayDateStr();
  const [month, setMonth] = useState(thisMonth);
  // Catatan boleh bertanggal nanti, jadi kalendernya bisa dibuka sampai bulan catatan terakhir
  const lastMonth = useMemo(
    () => transactions.reduce((last, t) => (t.date.slice(0, 7) > last ? t.date.slice(0, 7) : last), thisMonth),
    [transactions, thisMonth]
  );

  const calendar = useMemo(() => computeMonthCalendar(transactions, month, today), [transactions, month, today]);
  const upcoming = calendar.days.reduce((n, d) => (d.date > today ? n + d.count : n), 0);
  const [year, monthNo] = month.split('-').map(Number);

  return (
    <Card className="p-4 sm:p-6">
      <SectionHeading
        title={<>Kalender uang<TitleIkon name="kalender" /></>}
        description="Pilih tanggal untuk melihat isinya."
        action={
          <div className="flex items-center gap-1">
            <IconButton aria-label="Bulan sebelumnya" onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft className="h-5 w-5" />
            </IconButton>
            <span className="min-w-36 text-center font-display text-base font-medium text-ink" aria-live="polite">
              {MONTHS[monthNo - 1]} {year}
            </span>
            <IconButton
              aria-label="Bulan berikutnya"
              disabled={month >= lastMonth}
              onClick={() => setMonth(shiftMonth(month, 1))}
              className="disabled:opacity-30"
            >
              <ChevronRight className="h-5 w-5" />
            </IconButton>
          </div>
        }
      />

      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <Pill tone="in">Masuk {formatRupiah(calendar.income)}</Pill>
        <Pill tone="out">Keluar {formatRupiah(calendar.expense)}</Pill>
        {upcoming > 0 && <span className="text-ink-3">{upcoming} catatan bertanggal nanti belum dihitung.</span>}
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1 sm:gap-2">
        {DAY_LABELS.map((d) => (
          <div key={d} className="pb-0.5 text-center text-xs font-bold text-ink-3">{d}</div>
        ))}
        {Array.from({ length: calendar.leading }, (_, i) => (
          <div key={`kosong-${i}`} />
        ))}
        {calendar.days.map((d) => (
          <button
            key={d.date}
            type="button"
            disabled={d.count === 0}
            aria-label={`${formatDateId(d.date, 'long')}: masuk ${formatRupiah(d.income)}, keluar ${formatRupiah(d.expense)}`}
            title={d.count ? `Masuk ${formatRupiah(d.income)}, keluar ${formatRupiah(d.expense)}` : undefined}
            onClick={() => onOpenDay(d.date)}
            className={`flex h-[68px] min-w-0 flex-col rounded-lg bg-sunken p-0.5 tabular-nums disabled:cursor-default sm:h-[92px] sm:rounded-xl sm:p-1 ${
              d.date === today ? 'ring-2 ring-brand-ink' : ''
            } ${d.count > 0 ? 'hover:ring-2 hover:ring-brand-ink' : ''}`}
          >
            <span className={`px-1 text-left text-xs leading-[18px] font-bold sm:text-sm sm:leading-6 ${d.count ? 'text-ink' : 'text-ink-3'}`}>
              {d.day}
            </span>
            {d.count > 0 && (
              <span className="flex min-h-0 w-full flex-1 flex-col gap-0.5">
                {(['income', 'expense'] as const).map((type) => {
                  const max = type === 'income' ? calendar.maxIncome : calendar.maxExpense;
                  return d[type] > 0 ? (
                    <span
                      key={type}
                      className={`flex min-h-0 flex-1 items-center justify-center rounded-md text-[10px] leading-none font-bold sm:rounded-lg sm:text-[13px] ${heatClass(
                        Math.sqrt(d[type] / max),
                        type
                      )}`}
                    >
                      <span className="max-[430px]:hidden">{type === 'income' ? '+' : '-'}</span>
                      {compactRupiah(d[type])}
                    </span>
                  ) : null;
                })}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <HeatLegend types={['income', 'expense']} />
        <span className="text-xs text-ink-3">Makin pekat, makin besar nominalnya.</span>
      </div>
    </Card>
  );
}
