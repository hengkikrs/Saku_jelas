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
import {
  Card,
  Emoji,
  HeatLegend,
  SectionHeading,
  Segmented,
  TransactionRow,
  btnSecondary,
  heatClass,
  heatLevel,
} from './ui';

type HeatmapMode = 'location' | 'calendar' | 'time' | 'matrix';

interface HeatmapViewProps {
  transactions: TransactionItem[];
  onEdit: (tx: TransactionItem) => void;
}

// Stylized spatial coordinates on a clean 640x360 canvas representing Jabodetabek + key Indonesian hubs
const ZONE_COORDS: Record<District, { x: number; y: number; short: string }> = {
  'Jakarta Utara': { x: 256, y: 62, short: 'Jakut' },
  'Jakarta Barat': { x: 148, y: 122, short: 'Jakbar' },
  'Jakarta Pusat': { x: 256, y: 134, short: 'Jakpus' },
  'Jakarta Timur': { x: 358, y: 136, short: 'Jaktim' },
  'Jakarta Selatan': { x: 256, y: 224, short: 'Jaksel' },
  'Tangerang & BSD': { x: 86, y: 212, short: 'Tangerang / BSD' },
  'Bekasi & Depok': { x: 392, y: 230, short: 'Bekasi / Depok' },
  Bandung: { x: 472, y: 294, short: 'Bandung' },
  Surabaya: { x: 568, y: 226, short: 'Surabaya' },
  'Online & Digital': { x: 520, y: 82, short: 'Online / Digital' },
  Lainnya: { x: 96, y: 300, short: 'Lainnya' },
};

export function HeatmapView({ transactions, onEdit }: HeatmapViewProps) {
  const [mode, setMode] = useState<HeatmapMode>('location');
  const [selectedDistrict, setSelectedDistrict] = useState<District | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedTimeCell, setSelectedTimeCell] = useState<{
    dayIndex: number;
    blockIndex: number;
  } | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedMerchant, setSelectedMerchant] = useState<string | null>(null);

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
    Boolean(selectedMerchant);

  const clearFilters = () => {
    setSelectedDistrict(null);
    setSelectedDate(null);
    setSelectedTimeCell(null);
    setSelectedCategory(null);
    setSelectedMerchant(null);
  };

  const filteredTx = useMemo(() => {
    return expenses.filter((t) => {
      if (selectedDistrict && t.district !== selectedDistrict) return false;
      if (selectedDate && t.date !== selectedDate) return false;
      if (selectedCategory && t.category !== selectedCategory) return false;
      if (selectedMerchant && t.merchant !== selectedMerchant) return false;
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
  ]);

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectedDistrict) parts.push(selectedDistrict);
    if (selectedCategory) parts.push(selectedCategory);
    if (selectedMerchant) parts.push(selectedMerchant);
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
      {/* Summary Insights Strip */}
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

      {/* Main Heatmap Panel */}
      <Card className="space-y-5">
        <SectionHeading
          title={<>Sebaran pengeluaran<Emoji>🗺️</Emoji></>}
          description="Pilih area, tanggal, atau jam untuk melihat transaksinya di bawah."
          action={
            <Segmented
              label="Jenis peta pengeluaran"
              value={mode}
              onChange={setMode}
              options={[
                { id: 'location', label: 'Wilayah', icon: MapPin },
                { id: 'calendar', label: 'Kalender', icon: Calendar },
                { id: 'time', label: 'Jam', icon: Clock },
                { id: 'matrix', label: 'Kategori', icon: Grid3X3 },
              ]}
            />
          }
        />

        {/* Mode 1: Spatial Map + Ranked District Heat List */}
        {mode === 'location' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
            <div className="xl:col-span-7 rounded-xl border-2 border-line-strong bg-sunken/60 p-4 flex flex-col">
              <div className="mb-2 flex justify-end">
                <HeatLegend />
              </div>

              <div className="my-auto overflow-x-auto">
                <svg
                  viewBox="0 0 640 360"
                  className="block aspect-[16/9] w-full min-w-[540px]"
                  role="img"
                  aria-label="Peta panas lokasi pembayaran berdasarkan wilayah"
                >
                  <defs>
                    <radialGradient id="heatGlow" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="var(--heat-3)" stopOpacity="0.4" />
                      <stop offset="100%" stopColor="var(--heat-3)" stopOpacity="0" />
                    </radialGradient>
                  </defs>

                  {/* Stylized Jabodetabek ring & corridor lines */}
                  <ellipse
                    cx="256"
                    cy="152"
                    rx="172"
                    ry="114"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.2"
                    strokeDasharray="5 5"
                    className="text-line-strong"
                  />
                  <line
                    x1="256"
                    y1="152"
                    x2="472"
                    y2="294"
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                    className="text-line-strong"
                  />
                  <line
                    x1="472"
                    y1="294"
                    x2="568"
                    y2="226"
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                    className="text-line-strong"
                  />
                  <text
                    x="256"
                    y="26"
                    textAnchor="middle"
                    className="fill-ink-3 text-xs font-medium"
                  >
                    Zona Jabodetabek
                  </text>

                  {/* Heatmap Nodes */}
                  {districtStats.map((d) => {
                    const coord = ZONE_COORDS[d.district];
                    const isSelected = selectedDistrict === d.district;
                    const glowRadius = d.amount > 0 ? 30 + d.intensity * 62 : 0;
                    const coreRadius = d.amount > 0 ? 11 + d.intensity * 18 : 7;
                    const level = heatLevel(d.intensity);

                    return (
                      <g
                        key={d.district}
                        onClick={() => {
                          setSelectedDate(null);
                          setSelectedTimeCell(null);
                          setSelectedMerchant(null);
                          setSelectedDistrict(isSelected ? null : d.district);
                        }}
                        className="cursor-pointer group"
                      >
                        {glowRadius > 0 && (
                          <circle
                            cx={coord.x}
                            cy={coord.y}
                            r={glowRadius}
                            fill="url(#heatGlow)"
                          />
                        )}
                        <circle
                          cx={coord.x}
                          cy={coord.y}
                          r={coreRadius}
                          fill={`var(--heat-${level})`}
                          stroke={isSelected ? 'var(--stitch)' : 'var(--surface)'}
                          strokeWidth={isSelected ? 4 : 2}
                        />
                        {d.count > 0 && (
                          <text
                            x={coord.x}
                            y={coord.y + 4}
                            textAnchor="middle"
                            fill={`var(--heat-ink-${level})`}
                            className="pointer-events-none text-xs font-bold"
                          >
                            {d.count}
                          </text>
                        )}
                        <text
                          x={coord.x}
                          y={coord.y + coreRadius + 15}
                          textAnchor="middle"
                          className="fill-ink text-[13px] font-semibold pointer-events-none"
                        >
                          {coord.short}
                        </text>
                        {d.amount > 0 && (
                          <text
                            x={coord.x}
                            y={coord.y + coreRadius + 28}
                            textAnchor="middle"
                            className="fill-ink-2 text-xs pointer-events-none"
                          >
                            {formatRupiah(d.amount, true)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
              <p className="mt-2 text-xs text-ink-3">
                Angka di dalam lingkaran adalah jumlah pembayaran. Letak area disederhanakan.
              </p>
            </div>

            <div className="xl:col-span-5 flex flex-col gap-1">
              {districtStats.filter((d) => d.amount > 0).length === 0 ? (
                <div className="flex-1 flex items-center justify-center rounded-xl border border-dashed border-line-strong p-8 text-sm text-ink-3 text-center">
                  Belum ada data pengeluaran dengan wilayah tercatat.
                </div>
              ) : (
                districtStats
                  .filter((d) => d.amount > 0)
                  .map((d) => {
                    const isSelected = selectedDistrict === d.district;
                    return (
                      <button
                        key={d.district}
                        type="button"
                        onClick={() => {
                          setSelectedDate(null);
                          setSelectedTimeCell(null);
                          setSelectedMerchant(null);
                          setSelectedDistrict(isSelected ? null : d.district);
                        }}
                        aria-pressed={isSelected}
                        className={`rounded-lg px-3 py-2 text-left transition-colors ${
                          isSelected ? 'bg-brand-soft' : 'hover:bg-sunken'
                        }`}
                      >
                        <span className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate font-semibold text-ink">
                            {d.district}
                            <span className="ml-2 font-normal text-ink-3">{d.count}x</span>
                          </span>
                          <span className="shrink-0 font-bold text-ink tabular-nums">
                            {formatRupiah(d.amount)}
                          </span>
                        </span>
                        <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-sunken-strong">
                          <span
                            className="block h-full rounded-full bg-(--heat-3)"
                            style={{ width: `${Math.max(1, Math.round(d.intensity * 100))}%` }}
                          />
                        </span>
                      </button>
                    );
                  })
              )}
            </div>
          </div>
        )}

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
                        {ZONE_COORDS[dist]?.short ?? dist}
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

      {/* Merchant Density Heatmap Tiles */}
      <Card className=" space-y-4">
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
                    {m.count}x di {ZONE_COORDS[m.district]?.short ?? m.district}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      {/* Linked Filtered Transaction List */}
      <Card className="overflow-hidden p-0 sm:p-0">
        <SectionHeading
          title={hasFilter ? activeFilterSummary : 'Semua pengeluaran di peta'}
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
