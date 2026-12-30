'use client';

import React, { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  DAY_LABELS,
  HOUR_BLOCKS,
  computeCategoryRegionMatrix,
  computeMerchantStats,
  computeRegionHeatmap,
  computeTimeHeatmap,
  formatDateId,
  formatRupiah,
} from '@/lib/finance-utils';
import { regionOf } from '@/lib/geo';
import { computeFlowWeeks } from '@/lib/insights';
import type { CategoryBook } from '@/lib/categories';
import type { Category, TransactionItem, TransactionType } from '@/lib/types';
import { FlowWeeks, compactRupiah, frozenColumn } from './FlowCells';
import { Ikon, TitleIkon, type IkonName } from './Ikon';
import { useStore } from './StoreProvider';
import { MapPanel, type MapSelection } from './MapPanel';
import { TransactionRow } from './TransactionRow';
import { Card, HeatLegend, SectionHeading, Segmented, btnSecondary, heatClass } from './ui';

type HeatmapMode = 'location' | 'calendar' | 'time' | 'matrix';
export type FlowFilter = 'all' | TransactionType;

/** Bagian yang dipilih di peta atau tabel; daftar di bawah mengikutinya. */
type Selection =
  | { kind: 'spot'; spot: MapSelection }
  | { kind: 'time'; dayIndex: number; blockIndex: number }
  | { kind: 'cell'; type: TransactionType; category: Category; region: string }
  | { kind: 'merchant'; type: TransactionType; merchant: string };

interface HeatmapViewProps {
  transactions: TransactionItem[];
  /** Kalender 12 minggu memakai seluruh catatan supaya tidak terpotong filter periode */
  allTransactions: TransactionItem[];
  onOpen: (tx: TransactionItem) => void;
  onOpenDay: (date: string) => void;
  onEdit: (tx: TransactionItem) => void;
  onAddNew: () => void;
}

const SHORT_REGION: Record<string, string> = {
  'Jakarta Utara': 'Jakut',
  'Jakarta Barat': 'Jakbar',
  'Jakarta Pusat': 'Jakpus',
  'Jakarta Timur': 'Jaktim',
  'Jakarta Selatan': 'Jaksel',
  'Tangerang Selatan': 'Tangsel',
  'Online & Digital': 'Online',
};

const HEADING: Record<Exclude<HeatmapMode, 'location'>, { title: string; description: string; icon: IkonName }> = {
  calendar: {
    title: 'Sebaran pemasukan & pengeluaran',
    description: 'Pilih tanggal untuk melihat transaksi hari itu.',
    icon: 'kalender',
  },
  time: {
    title: 'Jam ramai transaksi',
    description: 'Pilih satu kotak untuk melihat transaksinya di bawah.',
    icon: 'jam',
  },
  matrix: {
    title: 'Kategori per wilayah',
    description: 'Pilih satu kotak untuk melihat transaksinya di bawah.',
    icon: 'donat',
  },
};

const FLOW_WORD: Record<FlowFilter, string> = {
  all: 'transaksi',
  income: 'pemasukan',
  expense: 'pengeluaran',
};

function timeCellOf(t: TransactionItem) {
  const hour = Number.parseInt(t.time.split(':')[0] ?? '12', 10);
  return {
    dayIndex: (new Date(`${t.date}T12:00:00`).getDay() + 6) % 7,
    blockIndex: HOUR_BLOCKS.findIndex((b) => hour >= b.start && hour <= b.end),
  };
}

function matches(t: TransactionItem, s: Selection): boolean {
  switch (s.kind) {
    case 'spot':
      return s.spot.txIds.includes(t.id);
    case 'time': {
      const cell = timeCellOf(t);
      return cell.dayIndex === s.dayIndex && cell.blockIndex === s.blockIndex;
    }
    case 'cell':
      return t.type === s.type && t.category === s.category && regionOf(t) === s.region;
    case 'merchant':
      return t.type === s.type && t.merchant === s.merchant;
  }
}

function describe(s: Selection, categories: CategoryBook): string {
  switch (s.kind) {
    case 'spot':
      return s.spot.label;
    case 'time':
      return `${DAY_LABELS[s.dayIndex]} jam ${HOUR_BLOCKS[s.blockIndex].label}`;
    case 'cell':
      return `${categories.name(s.category)}, ${s.region}`;
    case 'merchant':
      return s.merchant;
  }
}

export function HeatmapView({
  transactions,
  allTransactions,
  onOpen,
  onOpenDay,
  onEdit,
  onAddNew,
}: HeatmapViewProps) {
  const { categories } = useStore();
  const [mode, setMode] = useState<HeatmapMode>('location');
  const [flow, setFlow] = useState<FlowFilter>('all');
  const [selection, setSelection] = useState<Selection | null>(null);

  const types = useMemo<readonly TransactionType[]>(() => (flow === 'all' ? ['income', 'expense'] : [flow]), [flow]);
  const shown = useMemo(
    () => (flow === 'all' ? transactions : transactions.filter((t) => t.type === flow)),
    [transactions, flow]
  );

  const weeks = useMemo(() => computeFlowWeeks(allTransactions), [allTransactions]);
  const time = useMemo(
    () => ({ income: computeTimeHeatmap(shown, 'income'), expense: computeTimeHeatmap(shown, 'expense') }),
    [shown]
  );
  const matrix = useMemo(() => computeCategoryRegionMatrix(shown), [shown]);
  const merchants = useMemo(
    () =>
      flow === 'all'
        ? [...computeMerchantStats(shown, 'income', 3), ...computeMerchantStats(shown, 'expense', 7)]
        : computeMerchantStats(shown, flow),
    [shown, flow]
  );

  // Tiga angka teratas membahas pengeluaran, kecuali hanya pemasukan yang ditampilkan
  const focus: TransactionType = flow === 'income' ? 'income' : 'expense';
  const word = focus === 'income' ? 'masuk' : 'keluar';
  const topRegion = useMemo(() => computeRegionHeatmap(shown, focus)[0], [shown, focus]);
  const topMerchant = merchants.find((m) => m.type === focus);
  const peakTime = time[focus].reduce((best, cell) => (cell.amount > best.amount ? cell : best));

  const listed = useMemo(
    () => (selection ? shown.filter((t) => matches(t, selection)) : shown),
    [shown, selection]
  );
  const listedIncome = listed.reduce((sum, t) => (t.type === 'income' ? sum + t.amount : sum), 0);
  const listedExpense = listed.reduce((sum, t) => (t.type === 'expense' ? sum + t.amount : sum), 0);

  const spotKey = selection?.kind === 'spot' ? selection.spot.key : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Jenis tampilan"
          grid
          value={mode}
          onChange={(next) => {
            setSelection(null);
            setMode(next);
          }}
          options={[
            { id: 'location', label: 'Peta', icon: 'peta' },
            { id: 'calendar', label: 'Kalender', icon: 'kalender' },
            { id: 'time', label: 'Jam', icon: 'jam' },
            { id: 'matrix', label: 'Kategori', icon: 'donat' },
          ]}
        />
        <Segmented
          label="Jenis transaksi"
          value={flow}
          onChange={(next) => {
            setSelection(null);
            setFlow(next);
          }}
          options={[
            { id: 'all', label: 'Semua' },
            { id: 'income', label: 'Masuk', dot: 'var(--heat-in-3)' },
            { id: 'expense', label: 'Keluar', dot: 'var(--heat-3)' },
          ]}
        />
      </div>

      {mode === 'location' ? (
        <MapPanel
          transactions={shown}
          flow={flow}
          selectedKey={spotKey}
          onSelect={(spot) => setSelection(spot && { kind: 'spot', spot })}
          onAddNew={onAddNew}
        />
      ) : (
        <>
          <Card className="p-0 sm:p-0">
            <dl className="grid divide-y-2 divide-line md:grid-cols-3 md:divide-x-2 md:divide-y-0">
              {[
                {
                  label: `Wilayah ${word} terbesar`,
                  value: topRegion?.region,
                  note: topRegion
                    ? `${formatRupiah(topRegion.amount)} dari ${topRegion.count} transaksi`
                    : 'Isi lokasi saat mencatat transaksi',
                },
                {
                  label: focus === 'income' ? 'Sumber masuk terbesar' : 'Tempat keluar terbesar',
                  value: topMerchant?.merchant,
                  note: topMerchant
                    ? `${formatRupiah(topMerchant.amount)} dari ${topMerchant.count} transaksi`
                    : 'Belum ada catatan pada periode ini',
                },
                {
                  label: focus === 'income' ? 'Waktu paling cuan' : 'Waktu paling boros',
                  value:
                    peakTime.amount > 0
                      ? `${DAY_LABELS[peakTime.dayIndex]}, ${HOUR_BLOCKS[peakTime.blockIndex].label}`
                      : undefined,
                  note:
                    peakTime.amount > 0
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

          <Card className="space-y-5 max-sm:p-4">
            <SectionHeading
              title={<>{HEADING[mode].title}<TitleIkon name={HEADING[mode].icon} /></>}
              description={HEADING[mode].description}
            />

            {mode === 'calendar' && (
              <FlowWeeks weeks={weeks} types={types} onOpenDay={onOpenDay} />
            )}

            {mode === 'time' && (
              <div className="overflow-x-auto pb-2">
                <div className="grid min-w-[620px] grid-cols-[2.75rem_repeat(7,minmax(0,1fr))] gap-1.5">
                  <div className={frozenColumn} />
                  {HOUR_BLOCKS.map((b) => (
                    <div key={b.key} className="text-center text-xs font-bold text-ink-3 tabular-nums">
                      {b.label}
                    </div>
                  ))}
                  {DAY_LABELS.map((dayLabel, dayIndex) => (
                    <React.Fragment key={dayLabel}>
                      <div className={`${frozenColumn} flex items-center text-sm font-bold text-ink-2`}>{dayLabel}</div>
                      {HOUR_BLOCKS.map((b, blockIndex) => {
                        const parts = types
                          .map((type) => ({
                            type,
                            ...time[type].find((c) => c.dayIndex === dayIndex && c.blockIndex === blockIndex)!,
                          }))
                          .filter((c) => c.amount > 0);
                        const active =
                          selection?.kind === 'time' &&
                          selection.dayIndex === dayIndex &&
                          selection.blockIndex === blockIndex;
                        const summary =
                          parts
                            .map((p) => `${p.type === 'income' ? 'masuk' : 'keluar'} ${formatRupiah(p.amount)} (${p.count}x)`)
                            .join(', ') || 'kosong';
                        return (
                          <button
                            key={b.key}
                            type="button"
                            aria-pressed={active}
                            aria-label={`${dayLabel} jam ${b.label}, ${summary}`}
                            title={`${dayLabel} ${b.label}: ${summary}`}
                            onClick={() => setSelection(active ? null : { kind: 'time', dayIndex, blockIndex })}
                            className={`flex h-14 flex-col overflow-hidden rounded-lg text-xs font-bold tabular-nums ${
                              active ? 'ring-3 ring-brand-ink' : ''
                            }`}
                          >
                            {parts.length === 0 ? (
                              <span className="flex w-full flex-1 items-center justify-center heat-0">0</span>
                            ) : (
                              parts.map((p) => (
                                <span
                                  key={p.type}
                                  className={`flex w-full flex-1 items-center justify-center gap-1 ${heatClass(p.intensity, p.type)}`}
                                >
                                  {p.type === 'income' ? '+' : '-'}
                                  {compactRupiah(p.amount)}
                                </span>
                              ))
                            )}
                          </button>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}

            {mode === 'matrix' &&
              (matrix.rows.length === 0 ? (
                <p className="py-8 text-center text-sm text-ink-3">
                  Belum ada transaksi untuk membandingkan kategori dan wilayah.
                </p>
              ) : (
                <div className="overflow-x-auto pb-2">
                  <table className="-ml-1.5 w-[calc(100%+0.75rem)] border-separate border-spacing-1.5 text-xs">
                    <thead>
                      <tr>
                        <th className={`${frozenColumn} pb-1 text-left font-bold text-ink-3`}>Kategori</th>
                        {matrix.regions.map((region) => (
                          <th key={region} className="min-w-[76px] px-1 pb-1 text-center font-bold text-ink-2">
                            <span className="mx-auto block max-w-28 truncate" title={region}>
                              {SHORT_REGION[region] ?? region}
                            </span>
                          </th>
                        ))}
                        <th className="px-2 pb-1 text-right font-bold text-ink-3">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matrix.rows.map((row) => (
                        <tr key={`${row.type}-${row.category}`}>
                          <th scope="row" className={`${frozenColumn} text-left font-semibold text-ink`}>
                            <span className="flex w-28 items-center gap-1.5 sm:w-auto sm:whitespace-nowrap">
                              <Ikon name={categories.style(row.category).icon} />
                              {categories.name(row.category)}
                            </span>
                          </th>
                          {row.cells.map((cell) => {
                            const active =
                              selection?.kind === 'cell' &&
                              selection.type === row.type &&
                              selection.category === row.category &&
                              selection.region === cell.region;
                            return (
                              <td key={cell.region} className="p-0">
                                <button
                                  type="button"
                                  aria-pressed={active}
                                  aria-label={`${categories.name(row.category)} di ${cell.region}, ${row.type === 'income' ? 'masuk' : 'keluar'} ${formatRupiah(cell.amount)}`}
                                  onClick={() =>
                                    setSelection(
                                      active
                                        ? null
                                        : { kind: 'cell', type: row.type, category: row.category, region: cell.region }
                                    )
                                  }
                                  className={`flex h-11 w-full items-center justify-center rounded-lg font-bold tabular-nums ${heatClass(
                                    cell.intensity,
                                    row.type
                                  )} ${active ? 'ring-3 ring-brand-ink' : ''}`}
                                >
                                  {cell.amount > 0
                                    ? `${row.type === 'income' ? '+' : '-'}${compactRupiah(cell.amount)}`
                                    : '0'}
                                </button>
                              </td>
                            );
                          })}
                          <td
                            className={`px-2 text-right font-bold whitespace-nowrap tabular-nums ${
                              row.type === 'income' ? 'text-in' : 'text-out'
                            }`}
                          >
                            {formatRupiah(row.total, true)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}

            <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-xs text-ink-3">
              <span>
                {mode === 'calendar'
                  ? `12 minggu, ${formatDateId(weeks[0].start)} sampai hari ini. Tidak mengikuti filter periode.`
                  : 'Makin pekat, makin besar nominalnya.'}
              </span>
              <HeatLegend types={types} />
            </div>
          </Card>

          <Card className="space-y-4">
            <SectionHeading
              title={flow === 'income' ? 'Sumber uang masuk terbesar' : flow === 'expense' ? 'Tempat uang keluar terbesar' : 'Sumber dan tempat terbesar'}
              description="Pilih satu untuk melihat transaksinya di bawah."
            />
            {merchants.length === 0 ? (
              <p className="py-4 text-center text-sm text-ink-3">Belum ada catatan pada periode ini.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {merchants.map((m) => {
                  const active =
                    selection?.kind === 'merchant' && selection.type === m.type && selection.merchant === m.merchant;
                  return (
                    <button
                      key={`${m.type}-${m.merchant}`}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setSelection(active ? null : { kind: 'merchant', type: m.type, merchant: m.merchant })
                      }
                      className={`min-w-0 rounded-xl p-3.5 text-left ${heatClass(m.intensity, m.type)} ${
                        active ? 'ring-3 ring-brand-ink' : ''
                      }`}
                    >
                      <p className="truncate text-xs font-semibold">{m.merchant}</p>
                      <p className="mt-2 text-sm font-bold tabular-nums">
                        {m.type === 'income' ? '+ ' : '- '}
                        {formatRupiah(m.amount, true)}
                      </p>
                      <p className="mt-0.5 truncate text-xs">
                        {m.count}x, {SHORT_REGION[m.region] ?? m.region}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </>
      )}

      <Card className="overflow-hidden p-0 sm:p-0">
        <SectionHeading
          title={selection ? describe(selection, categories) : `Semua ${FLOW_WORD[flow]} periode ini`}
          description={
            <span className="tabular-nums">
              {listed.length} transaksi
              {listedIncome > 0 && <>, masuk <strong className="text-in">{formatRupiah(listedIncome)}</strong></>}
              {listedExpense > 0 && <>, keluar <strong className="text-out">{formatRupiah(listedExpense)}</strong></>}
            </span>
          }
          className="px-4 pt-5 pb-4 sm:px-6"
          action={
            selection && (
              <button type="button" onClick={() => setSelection(null)} className={btnSecondary}>
                <RotateCcw className="h-4 w-4" />
                Hapus pilihan
              </button>
            )
          }
        />
        {listed.length === 0 ? (
          <p className="border-t border-line p-8 text-center text-sm text-ink-3">
            Tidak ada {FLOW_WORD[flow]} pada pilihan ini.
          </p>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {listed.slice(0, 12).map((tx) => (
              <TransactionRow key={tx.id} tx={tx} onOpen={onOpen} onEdit={onEdit} />
            ))}
          </ul>
        )}
        {listed.length > 12 && (
          <p className="border-t border-line px-4 py-3 text-sm text-ink-3 sm:px-6">
            Menampilkan 12 dari {listed.length} transaksi. Pilih salah satu bagian di atas untuk mempersempit.
          </p>
        )}
      </Card>
    </div>
  );
}
