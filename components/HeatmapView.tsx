'use client';

import React, { useMemo, useState } from 'react';
import { Calendar, Clock, Grid3X3, MapPin, RotateCcw } from 'lucide-react';
import {
  DAY_LABELS,
  HOUR_BLOCKS,
  computeCalendarHeatmap,
  computeCategoryDistrictMatrix,
  computeDistrictHeatmap,
  computeMerchantStats,
  computeTimeHeatmap,
  formatDateId,
  formatRupiah,
} from '@/lib/finance-utils';
import type { District, TransactionItem } from '@/lib/types';
import { MapPanel, type MapSelection } from './MapPanel';
import {
  Card,
  Emoji,
  HeatLegend,
  SectionHeading,
  Segmented,
  TransactionRow,
  btnSecondary,
  heatClass,
} from './ui';

type HeatmapMode = 'location' | 'calendar' | 'time' | 'matrix';

interface HeatmapViewProps {
  transactions: TransactionItem[];
  onEdit: (tx: TransactionItem) => void;
  onAddNew: () => void;
}

const SHORT_DISTRICT: Partial<Record<District, string>> = {
  'Jakarta Utara': 'Jakut',
  'Jakarta Barat': 'Jakbar',
  'Jakarta Pusat': 'Jakpus',
  'Jakarta Timur': 'Jaktim',
  'Jakarta Selatan': 'Jaksel',
  'Tangerang & BSD': 'Tangerang / BSD',
  'Bekasi & Depok': 'Bekasi / Depok',
  'Online & Digital': 'Online',
};

export function HeatmapView({ transactions, onEdit, onAddNew }: HeatmapViewProps) {
  const [mode, setMode] = useState<HeatmapMode>('location');
  const [selectedDistrict, setSelectedDistrict] = useState<District | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedTimeCell, setSelectedTimeCell] = useState<{
    dayIndex: number;
    blockIndex: number;
  } | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedMerchant, setSelectedMerchant] = useState<string | null>(null);
  const [selectedSpot, setSelectedSpot] = useState<MapSelection | null>(null);

  const expenses = useMemo(
    () => transactions.filter((t) => t.type === 'expense'),
    [transactions]
  );

  const districtStats = useMemo(() => computeDistrictHeatmap(expenses), [expenses]);
  const calendarDays = useMemo(() => computeCalendarHeatmap(expenses, 84), [expenses]);
  const timeCells = useMemo(() => computeTimeHeatmap(expenses), [expenses]);
  const matrix = useMemo(() => computeCategoryDistrictMatrix(expenses, 6), [expenses]);
  const merchantStats = useMemo(() => computeMerchantStats(expenses, 10), [expenses]);

  const peakTime = useMemo(() => {
    const sorted = [...timeCells].sort((a, b) => b.amount - a.amount);
    return sorted[0]?.amount > 0 ? sorted[0] : null;
  }, [timeCells]);

  const topDistrict = districtStats[0]?.amount > 0 ? districtStats[0] : null;
  const topMerchant = merchantStats[0]?.amount > 0 ? merchantStats[0] : null;

  const hasFilter =
    Boolean(selectedDistrict) ||
    Boolean(selectedDate) ||
    Boolean(selectedTimeCell) ||
    Boolean(selectedCategory) ||
    Boolean(selectedMerchant) ||
    Boolean(selectedSpot);

  const clearFilters = () => {
    setSelectedDistrict(null);
    setSelectedDate(null);
    setSelectedTimeCell(null);
    setSelectedCategory(null);
    setSelectedMerchant(null);
    setSelectedSpot(null);
  };

  const filteredTx = useMemo(() => {
    return expenses.filter((t) => {
      if (selectedDistrict && t.district !== selectedDistrict) return false;
      if (selectedDate && t.date !== selectedDate) return false;
      if (selectedCategory && t.category !== selectedCategory) return false;
      if (selectedMerchant && t.merchant !== selectedMerchant) return false;
      if (selectedSpot && !selectedSpot.txIds.includes(t.id)) return false;
      if (selectedTimeCell) {
        const jsDay = new Date(`${t.date}T12:00:00`).getDay();
        const dayIndex = jsDay === 0 ? 6 : jsDay - 1;
        const hour = Number.parseInt(t.time.split(':')[0] ?? '12', 10);
        const block = HOUR_BLOCKS[selectedTimeCell.blockIndex];
        if (dayIndex !== selectedTimeCell.dayIndex) return false;
        if (hour < block.start || hour > block.end) return false;
      }
      return true;
    });
  }, [
    expenses,
    selectedDistrict,
    selectedDate,
    selectedTimeCell,
    selectedCategory,
    selectedMerchant,
    selectedSpot,
  ]);

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectedDistrict) parts.push(selectedDistrict);
    if (selectedCategory) parts.push(selectedCategory);
    if (selectedMerchant) parts.push(selectedMerchant);
    if (selectedSpot) parts.push(selectedSpot.label);
    if (selectedDate) parts.push(formatDateId(selectedDate, 'long'));
    if (selectedTimeCell) {
      parts.push(
        `${DAY_LABELS[selectedTimeCell.dayIndex]} jam ${HOUR_BLOCKS[selectedTimeCell.blockIndex].label}`
      );
    }
    return parts.join(', ');
  }, [
    selectedDistrict,
    selectedCategory,
    selectedMerchant,
    selectedDate,
    selectedTimeCell,
    selectedSpot,
  ]);

  // Group calendar days into 12 columns of 7 rows
  const calendarWeeks = useMemo(() => {
    const weeks: (typeof calendarDays)[] = [];
    for (let i = 0; i < calendarDays.length; i += 7) {
      weeks.push(calendarDays.slice(i, i + 7));
    }
    return weeks;
  }, [calendarDays]);

  return (
    <div className="space-y-6">
      <Segmented
        label="Jenis peta pengeluaran"
        value={mode}
        onChange={(next) => {
          clearFilters();
          setMode(next);
        }}
        options={[
          { id: 'location', label: 'Peta', icon: MapPin },
          { id: 'calendar', label: 'Kalender', icon: Calendar },
          { id: 'time', label: 'Jam', icon: Clock },
          { id: 'matrix', label: 'Kategori', icon: Grid3X3 },
        ]}
      />

      {mode === 'location' && (
        <MapPanel
          transactions={expenses}
          selectedKey={selectedSpot?.key ?? null}
          onSelect={setSelectedSpot}
          onAddNew={onAddNew}
        />
      )}

      {mode !== 'location' && (
      <Card className="p-0 sm:p-0">
        <dl className="grid divide-y-2 divide-line md:grid-cols-3 md:divide-x-2 md:divide-y-0">
          {[
            {
              label: 'Wilayah teratas',
              value: topDistrict?.district,
              note: topDistrict
                ? `${formatRupiah(topDistrict.amount)} dari ${topDistrict.count} transaksi`
                : 'Isi wilayah saat mencatat transaksi',
            },
            {
              label: 'Tempat teratas',
              value: topMerchant?.merchant,
              note: topMerchant
                ? `${formatRupiah(topMerchant.amount)} dari ${topMerchant.count} kali bayar`
                : 'Catat pengeluaran harian Anda',
            },
            {
              label: 'Waktu paling boros',
              value: peakTime
                ? `${DAY_LABELS[peakTime.dayIndex]}, ${HOUR_BLOCKS[peakTime.blockIndex].label}`
                : undefined,
              note: peakTime
                ? `${formatRupiah(peakTime.amount)} dari ${peakTime.count} transaksi`
                : 'Isi jam saat mencatat transaksi',
            },
          ].map((item) => (
            <div key={item.label} className="min-w-0 px-5 py-4 sm:px-6 sm:py-5">
              <dt className="text-sm text-ink-3">{item.label}</dt>
              <dd className="mt-0.5 truncate font-display text-lg font-medium text-ink">
                {item.value ?? 'Belum ada data'}
              </dd>
              <dd className="text-sm text-ink-3 tabular-nums">{item.note}</dd>
            </div>
          ))}
        </dl>
      </Card>
      )}

      {mode !== 'location' && (
      <Card className="space-y-5">
        <SectionHeading
          title={<>Sebaran pengeluaran<Emoji>🔥</Emoji></>}
          description="Pilih tanggal, jam, atau kategori untuk melihat transaksinya di bawah."
        />

        {/* Mode 2: 12-week Daily Calendar Heatmap */}
        {mode === 'calendar' && (
          <div className="space-y-4">
            <div className="overflow-x-auto pb-2">
              <div className="min-w-[660px] flex gap-2">
                <div className="grid grid-rows-7 gap-1.5 pr-1 text-xs font-medium text-ink-3 shrink-0">
                  {DAY_LABELS.map((dl) => (
                    <div key={dl} className="h-10 flex items-center justify-end">
                      {dl}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-12 gap-1.5 flex-1">
                  {calendarWeeks.map((week, wi) => (
                    <div key={wi} className="space-y-1.5">
                      {week.map((day) => {
                        const active = selectedDate === day.date;
                        return (
                          <button
                            key={day.date}
                            type="button"
                            onClick={() => {
                              setSelectedDistrict(null);
                              setSelectedTimeCell(null);
                              setSelectedMerchant(null);
                              setSelectedDate(active ? null : day.date);
                            }}
                            title={`${formatDateId(day.date, 'long')} — ${formatRupiah(day.amount)} (${day.count} transaksi)`}
                            aria-label={`${formatDateId(day.date, 'long')}, pengeluaran ${formatRupiah(day.amount)}, ${day.count} transaksi`}
                            className={`w-full h-10 rounded-md text-xs tabular-nums flex items-center justify-center heat-${day.level} ${active ? 'ring-3 ring-brand-ink' : ''}`}
                          >
                            {day.date.slice(8, 10)}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
              <span>12 minggu terakhir. Angka di kotak adalah tanggal.</span>
              <HeatLegend from="Kosong" to="Tertinggi" />
            </div>
          </div>
        )}

        {/* Mode 3: Day x Hour Block Heatmap */}
        {mode === 'time' && (
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[600px] space-y-2">
              <div className="grid grid-cols-8 gap-2 text-xs font-medium text-ink-3">
                <div className="px-2">Hari / Jam</div>
                {HOUR_BLOCKS.map((b) => (
                  <div key={b.key} className="text-center tabular-nums">
                    {b.label}
                  </div>
                ))}
              </div>
              {DAY_LABELS.map((dayLabel, dayIndex) => (
                <div key={dayLabel} className="grid grid-cols-8 gap-2 items-center">
                  <div className="px-2 text-xs font-medium text-ink-2">
                    {dayLabel}
                  </div>
                  {HOUR_BLOCKS.map((b, blockIndex) => {
                    const cell = timeCells.find(
                      (c) => c.dayIndex === dayIndex && c.blockIndex === blockIndex
                    )!;
                    const active =
                      selectedTimeCell?.dayIndex === dayIndex &&
                      selectedTimeCell?.blockIndex === blockIndex;
                    return (
                      <button
                        key={b.key}
                        type="button"
                        onClick={() => {
                          setSelectedDistrict(null);
                          setSelectedDate(null);
                          setSelectedMerchant(null);
                          setSelectedTimeCell(
                            active ? null : { dayIndex, blockIndex }
                          );
                        }}
                        title={`${dayLabel} ${b.label}: ${formatRupiah(cell.amount)} (${cell.count}x)`}
                        className={`h-14 rounded-lg p-1.5 flex flex-col items-center justify-center text-center ${heatClass(
                          cell.intensity
                        )} ${active ? 'ring-3 ring-brand-ink' : ''}`}
                      >
                        <span className="text-xs font-semibold tabular-nums leading-tight">
                          {cell.amount > 0 ? formatRupiah(cell.amount, true).replace('Rp ', '') : '0'}
                        </span>
                        {cell.count > 0 && (
                          <span className="text-xs leading-tight mt-0.5">
                            {cell.count}x
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Mode 4: Category x District Matrix */}
        {mode === 'matrix' && (
          <div className="overflow-x-auto pb-2">
            {matrix.rows.length === 0 ? (
              <p className="text-sm text-ink-3 text-center py-8">
                Belum ada data transaksi untuk membuat matriks kategori dan wilayah.
              </p>
            ) : (
              <table className="w-full min-w-[640px] border-separate border-spacing-1.5 text-xs">
                <thead>
                  <tr>
                    <th className="text-left font-medium text-ink-3 px-2 pb-1">
                      Kategori
                    </th>
                    {matrix.districts.map((dist) => (
                      <th
                        key={dist}
                        className="text-center font-medium text-ink-2 px-1 pb-1"
                      >
                        {SHORT_DISTRICT[dist] ?? dist}
                      </th>
                    ))}
                    <th className="text-right font-medium text-ink-3 px-2 pb-1">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {matrix.rows.map((row) => (
                    <tr key={row.category}>
                      <td className="font-medium text-ink px-2 whitespace-nowrap">
                        {row.category}
                      </td>
                      {row.cells.map((cell) => {
                        const active =
                          selectedCategory === row.category &&
                          selectedDistrict === cell.district;
                        return (
                          <td key={cell.district} className="p-0">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDate(null);
                                setSelectedTimeCell(null);
                                setSelectedMerchant(null);
                                if (active) {
                                  setSelectedCategory(null);
                                  setSelectedDistrict(null);
                                } else {
                                  setSelectedCategory(row.category);
                                  setSelectedDistrict(cell.district);
                                }
                              }}
                              className={`w-full h-11 rounded-lg tabular-nums flex items-center justify-center ${heatClass(
                                cell.intensity
                              )} ${active ? 'ring-3 ring-brand-ink' : ''}`}
                            >
                              {cell.amount > 0
                                ? formatRupiah(cell.amount, true).replace('Rp ', '')
                                : '0'}
                            </button>
                          </td>
                        );
                      })}
                      <td className="text-right font-semibold tabular-nums text-ink px-2 whitespace-nowrap">
                        {formatRupiah(row.total, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </Card>
      )}

      {/* Merchant Density Heatmap Tiles */}
      {mode !== 'location' && (
      <Card className="space-y-4">
        <SectionHeading
          title="Tempat yang paling sering dikunjungi"
          description="Semakin pekat warnanya, semakin besar uang yang keluar di sana."
        />

        {merchantStats.length === 0 ? (
          <p className="text-sm text-ink-3 py-4 text-center">
            Belum ada merchant tercatat.
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {merchantStats.map((m) => {
              const active = selectedMerchant === m.merchant;
              return (
                <button
                  key={m.merchant}
                  type="button"
                  onClick={() => {
                    setSelectedDistrict(null);
                    setSelectedDate(null);
                    setSelectedTimeCell(null);
                    setSelectedCategory(null);
                    setSelectedMerchant(active ? null : m.merchant);
                  }}
                  className={`p-3.5 rounded-xl text-left ${heatClass(
                    m.intensity
                  )} ${active ? 'ring-3 ring-brand-ink' : ''}`}
                >
                  <p className="text-xs font-semibold truncate">{m.merchant}</p>
                  <p className="text-sm font-semibold tabular-nums mt-2">
                    {formatRupiah(m.amount, true)}
                  </p>
                  <p className="text-xs truncate mt-0.5">
                    {m.count}x di {SHORT_DISTRICT[m.district] ?? m.district}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </Card>
      )}

      {/* Linked Filtered Transaction List */}
      <Card className="overflow-hidden p-0 sm:p-0">
        <SectionHeading
          title={hasFilter ? activeFilterSummary : 'Semua pengeluaran periode ini'}
          description={
            <span className="tabular-nums">
              {filteredTx.length} transaksi, total{' '}
              <strong className="text-ink">
                {formatRupiah(filteredTx.reduce((s, t) => s + t.amount, 0))}
              </strong>
            </span>
          }
          className="px-4 pt-5 pb-4 sm:px-6"
          action={
            hasFilter && (
              <button type="button" onClick={clearFilters} className={btnSecondary}>
                <RotateCcw className="h-4 w-4" />
                Hapus pilihan
              </button>
            )
          }
        />
        {filteredTx.length === 0 ? (
          <p className="border-t border-line p-8 text-center text-sm text-ink-3">
            Tidak ada pengeluaran pada pilihan ini.
          </p>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {filteredTx.slice(0, 12).map((tx) => (
              <TransactionRow key={tx.id} tx={tx} onEdit={onEdit} />
            ))}
          </ul>
        )}
        {filteredTx.length > 12 && (
          <p className="border-t border-line px-4 py-3 text-sm text-ink-3 sm:px-6">
            Menampilkan 12 dari {filteredTx.length} transaksi. Pilih area di peta untuk mempersempit.
          </p>
        )}
      </Card>
    </div>
  );
}
