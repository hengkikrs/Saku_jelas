'use client';

import React, { useMemo, useState } from 'react';
import { Calendar, Clock, Grid3X3, MapPin, Pencil, RotateCcw, Store } from 'lucide-react';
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

function getHeatColor(intensity: number): string {
  if (intensity <= 0) return 'rgba(148, 163, 184, 0.14)';
  if (intensity < 0.25) return '#CCFBF1';
  if (intensity < 0.5) return '#5EEAD4';
  if (intensity < 0.75) return '#14B8A6';
  return '#0F766E';
}

function getHeatClass(intensity: number): string {
  if (intensity <= 0) return 'bg-slate-100 dark:bg-slate-800/60 text-slate-400';
  if (intensity < 0.25) return 'bg-teal-100 dark:bg-teal-950/60 text-teal-950 dark:text-teal-200';
  if (intensity < 0.5) return 'bg-teal-300 dark:bg-teal-800/80 text-teal-950 dark:text-teal-50';
  if (intensity < 0.75) return 'bg-teal-500 text-white';
  return 'bg-[#0F766E] text-white';
}

function getCalendarLevelClass(level: 0 | 1 | 2 | 3 | 4): string {
  switch (level) {
    case 4:
      return 'bg-[#0F766E] text-white border-[#0D9488]';
    case 3:
      return 'bg-teal-500 text-white border-teal-500';
    case 2:
      return 'bg-teal-300 dark:bg-teal-800 text-teal-950 dark:text-teal-50 border-teal-300 dark:border-teal-700';
    case 1:
      return 'bg-teal-100 dark:bg-teal-950 text-teal-900 dark:text-teal-200 border-teal-200 dark:border-teal-900';
    default:
      return 'bg-slate-100 dark:bg-slate-800/70 text-slate-400 border-slate-200/70 dark:border-slate-700/60';
  }
}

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
    return parts.join(' · ');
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
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Wilayah Paling Sering
          </p>
          <p className="text-lg font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100 mt-1 truncate">
            {topDistrict?.district ?? 'Belum ada data'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {topDistrict
              ? `${formatRupiah(topDistrict.amount)} · ${topDistrict.count} transaksi`
              : 'Tambahkan lokasi pada transaksi'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Toko / Tempat Teratas
          </p>
          <p className="text-lg font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100 mt-1 truncate">
            {topMerchant?.merchant ?? 'Belum ada data'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {topMerchant
              ? `${formatRupiah(topMerchant.amount)} · ${topMerchant.count} kali bayar`
              : 'Mulai catat pengeluaran harian'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Waktu Pengeluaran Tertinggi
          </p>
          <p className="text-lg font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100 mt-1">
            {peakTime
              ? `${DAY_LABELS[peakTime.dayIndex]}, ${HOUR_BLOCKS[peakTime.blockIndex].label}`
              : 'Belum ada data'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
            {peakTime
              ? `${formatRupiah(peakTime.amount)} · ${peakTime.count} transaksi`
              : 'Waktu tercatat otomatis dari struk'}
          </p>
        </div>
      </section>

      {/* Main Heatmap Panel */}
      <section className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
              Peta Kepadatan Pembayaran
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Klik area, kotak hari, jam, atau toko mana saja untuk melihat daftar transaksinya di bawah.
            </p>
          </div>

          <div
            className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit"
            role="tablist"
            aria-label="Jenis peta pengeluaran"
          >
            {(
              [
                { id: 'location', label: 'Wilayah & Peta', icon: MapPin },
                { id: 'calendar', label: 'Kalender', icon: Calendar },
                { id: 'time', label: 'Hari & Jam', icon: Clock },
                { id: 'matrix', label: 'Kategori × Area', icon: Grid3X3 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-[#111923] text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Mode 1: Spatial Map + Ranked District Heat List */}
        {mode === 'location' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#0D141C] p-4 flex flex-col">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-3">
                <span>Peta Panas Wilayah Transaksi</span>
                <span className="inline-flex items-center gap-2">
                  Rendah
                  <span className="inline-flex gap-1">
                    <span className="w-3 h-3 rounded-sm bg-teal-100 dark:bg-teal-950" />
                    <span className="w-3 h-3 rounded-sm bg-teal-300 dark:bg-teal-800" />
                    <span className="w-3 h-3 rounded-sm bg-teal-500" />
                    <span className="w-3 h-3 rounded-sm bg-[#0F766E]" />
                  </span>
                  Tinggi
                </span>
              </div>

              <div className="relative w-full overflow-hidden rounded-lg aspect-[16/9]">
                <svg
                  viewBox="0 0 640 360"
                  className="w-full h-full"
                  role="img"
                  aria-label="Peta panas lokasi pembayaran berdasarkan wilayah"
                >
                  <defs>
                    <radialGradient id="heatGlow" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#0F766E" stopOpacity="0.45" />
                      <stop offset="60%" stopColor="#14B8A6" stopOpacity="0.16" />
                      <stop offset="100%" stopColor="#14B8A6" stopOpacity="0" />
                    </radialGradient>
                    <radialGradient id="heatGlowWarm" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#E11D48" stopOpacity="0.38" />
                      <stop offset="55%" stopColor="#F43F5E" stopOpacity="0.14" />
                      <stop offset="100%" stopColor="#F43F5E" stopOpacity="0" />
                    </radialGradient>
                    <pattern id="mapGrid" width="40" height="40" patternUnits="userSpaceOnUse">
                      <path
                        d="M 40 0 L 0 0 0 40"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="0.6"
                        className="text-slate-200 dark:text-slate-800"
                      />
                    </pattern>
                  </defs>

                  <rect width="640" height="360" fill="url(#mapGrid)" />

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
                    className="text-slate-300 dark:text-slate-700"
                  />
                  <line
                    x1="256"
                    y1="152"
                    x2="472"
                    y2="294"
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                    className="text-slate-300 dark:text-slate-700"
                  />
                  <line
                    x1="472"
                    y1="294"
                    x2="568"
                    y2="226"
                    stroke="currentColor"
                    strokeWidth="1"
                    strokeDasharray="3 4"
                    className="text-slate-300 dark:text-slate-700"
                  />
                  <text
                    x="256"
                    y="26"
                    textAnchor="middle"
                    className="fill-slate-400 dark:fill-slate-500 text-[10px] font-medium"
                  >
                    Zona Jabodetabek
                  </text>

                  {/* Heatmap Nodes */}
                  {districtStats.map((d) => {
                    const coord = ZONE_COORDS[d.district];
                    const isSelected = selectedDistrict === d.district;
                    const glowRadius = d.amount > 0 ? 30 + d.intensity * 62 : 0;
                    const coreRadius = d.amount > 0 ? 11 + d.intensity * 18 : 7;
                    const fill =
                      d.intensity >= 0.75
                        ? '#E11D48'
                        : getHeatColor(d.intensity);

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
                            fill={d.intensity >= 0.75 ? 'url(#heatGlowWarm)' : 'url(#heatGlow)'}
                          />
                        )}
                        <circle
                          cx={coord.x}
                          cy={coord.y}
                          r={coreRadius}
                          fill={d.amount > 0 ? fill : '#CBD5E1'}
                          stroke={isSelected ? '#0F172A' : '#FFFFFF'}
                          strokeWidth={isSelected ? 3 : 2}
                          opacity={d.amount > 0 ? 0.94 : 0.45}
                        />
                        {d.count > 0 && (
                          <text
                            x={coord.x}
                            y={coord.y + 4}
                            textAnchor="middle"
                            className="fill-white text-[10px] font-mono font-semibold pointer-events-none"
                          >
                            {d.count}
                          </text>
                        )}
                        <text
                          x={coord.x}
                          y={coord.y + coreRadius + 14}
                          textAnchor="middle"
                          className="fill-slate-700 dark:fill-slate-200 text-[11px] font-medium pointer-events-none"
                        >
                          {coord.short}
                        </text>
                        {d.amount > 0 && (
                          <text
                            x={coord.x}
                            y={coord.y + coreRadius + 26}
                            textAnchor="middle"
                            className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono pointer-events-none"
                          >
                            {formatRupiah(d.amount, true)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                Angka di dalam lingkaran menunjukkan jumlah kali pembayaran. Lingkaran merah menandai zona pengeluaran tertinggi.
              </p>
            </div>

            <div className="xl:col-span-5 flex flex-col gap-2.5">
              {districtStats.filter((d) => d.amount > 0).length === 0 ? (
                <div className="flex-1 flex items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-sm text-slate-500 text-center">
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
                        className={`p-3.5 rounded-xl border text-left transition-colors ${
                          isSelected
                            ? 'border-[#0F766E] bg-teal-50/70 dark:bg-teal-950/40'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {d.district}
                          </span>
                          <span className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                            {formatRupiah(d.amount)}
                          </span>
                        </div>
                        <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              d.intensity >= 0.75 ? 'bg-rose-600' : 'bg-[#0F766E]'
                            }`}
                            style={{ width: `${Math.max(6, Math.round(d.intensity * 100))}%` }}
                          />
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 truncate">
                          {d.count} transaksi · Terbanyak di {d.topMerchant}
                        </p>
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
                <div className="grid grid-rows-7 gap-1.5 pr-1 text-[10px] font-medium text-slate-400 dark:text-slate-500 shrink-0">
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
                            className={`w-full h-10 rounded-md border text-[11px] font-mono tabular-nums flex items-center justify-center transition-transform hover:scale-105 ${getCalendarLevelClass(
                              day.level
                            )} ${active ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1' : ''}`}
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
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Menampilkan intensitas pengeluaran 84 hari (12 minggu) terakhir. Angka adalah tanggal.</span>
              <span className="inline-flex items-center gap-1.5">
                Kosong
                <span className="w-3.5 h-3.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700" />
                <span className="w-3.5 h-3.5 rounded bg-teal-100 dark:bg-teal-950" />
                <span className="w-3.5 h-3.5 rounded bg-teal-300 dark:bg-teal-800" />
                <span className="w-3.5 h-3.5 rounded bg-teal-500" />
                <span className="w-3.5 h-3.5 rounded bg-[#0F766E]" />
                Sangat Tinggi
              </span>
            </div>
          </div>
        )}

        {/* Mode 3: Day x Hour Block Heatmap */}
        {mode === 'time' && (
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[600px] space-y-2">
              <div className="grid grid-cols-8 gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <div className="px-2">Hari / Jam</div>
                {HOUR_BLOCKS.map((b) => (
                  <div key={b.key} className="text-center font-mono">
                    {b.label}
                  </div>
                ))}
              </div>
              {DAY_LABELS.map((dayLabel, dayIndex) => (
                <div key={dayLabel} className="grid grid-cols-8 gap-2 items-center">
                  <div className="px-2 text-xs font-medium text-slate-700 dark:text-slate-300">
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
                        className={`h-14 rounded-lg p-1.5 flex flex-col items-center justify-center text-center transition-transform hover:scale-[1.03] ${getHeatClass(
                          cell.intensity
                        )} ${active ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1' : ''}`}
                      >
                        <span className="text-[11px] font-mono font-semibold tabular-nums leading-tight">
                          {cell.amount > 0 ? formatRupiah(cell.amount, true).replace('Rp ', '') : '—'}
                        </span>
                        {cell.count > 0 && (
                          <span className="text-[10px] opacity-85 leading-tight mt-0.5">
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
              <p className="text-sm text-slate-500 text-center py-8">
                Belum ada data transaksi untuk membuat matriks kategori dan wilayah.
              </p>
            ) : (
              <table className="w-full min-w-[640px] border-separate border-spacing-1.5 text-xs">
                <thead>
                  <tr>
                    <th className="text-left font-medium text-slate-500 dark:text-slate-400 px-2 pb-1">
                      Kategori
                    </th>
                    {matrix.districts.map((dist) => (
                      <th
                        key={dist}
                        className="text-center font-medium text-slate-600 dark:text-slate-300 px-1 pb-1"
                      >
                        {ZONE_COORDS[dist]?.short ?? dist}
                      </th>
                    ))}
                    <th className="text-right font-medium text-slate-500 dark:text-slate-400 px-2 pb-1">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {matrix.rows.map((row) => (
                    <tr key={row.category}>
                      <td className="font-medium text-slate-800 dark:text-slate-200 px-2 whitespace-nowrap">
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
                              className={`w-full h-11 rounded-lg font-mono tabular-nums flex items-center justify-center transition-transform hover:scale-[1.03] ${getHeatClass(
                                cell.intensity
                              )} ${active ? 'ring-2 ring-slate-900 dark:ring-white' : ''}`}
                            >
                              {cell.amount > 0
                                ? formatRupiah(cell.amount, true).replace('Rp ', '')
                                : '—'}
                            </button>
                          </td>
                        );
                      })}
                      <td className="text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 px-2 whitespace-nowrap">
                        {formatRupiah(row.total, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>

      {/* Merchant Density Heatmap Tiles */}
      <section className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
              Toko & Merchant Paling Sering Dikunjungi
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Semakin pekat warna kotaknya, semakin besar total pengeluaran di tempat tersebut.
            </p>
          </div>
          <Store className="w-4 h-4 text-slate-400" aria-hidden="true" />
        </div>

        {merchantStats.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center">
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
                  className={`p-3.5 rounded-xl text-left transition-transform hover:-translate-y-0.5 ${getHeatClass(
                    m.intensity
                  )} ${active ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1' : ''}`}
                >
                  <p className="text-xs font-semibold truncate">{m.merchant}</p>
                  <p className="text-sm font-mono font-semibold tabular-nums mt-2">
                    {formatRupiah(m.amount, true)}
                  </p>
                  <p className="text-[11px] opacity-85 truncate mt-0.5">
                    {m.count}x · {ZONE_COORDS[m.district]?.short ?? m.district}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Linked Filtered Transaction List */}
      <section className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
              {hasFilter
                ? `Transaksi pada: ${activeFilterSummary}`
                : 'Semua Pengeluaran pada Peta'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {filteredTx.length} transaksi · Total{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {formatRupiah(filteredTx.reduce((s, t) => s + t.amount, 0))}
              </span>
            </p>
          </div>
          {hasFilter && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filter
            </button>
          )}
        </div>

        {filteredTx.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">
            Tidak ada pengeluaran pada pilihan filter ini.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {filteredTx.slice(0, 12).map((tx) => (
              <div
                key={tx.id}
                className="px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/35"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {tx.merchant}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {tx.district} · {tx.category} · {formatDateId(tx.date)} {tx.time}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatRupiah(tx.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onEdit(tx)}
                    aria-label={`Ubah ${tx.merchant}`}
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
