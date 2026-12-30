'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { formatRupiah } from '@/lib/finance-utils';
import { computeMapPlaces, computeMapZones } from '@/lib/geo';
import { ALL_CATEGORIES, EXPENSE_CATEGORIES, INCOME_CATEGORIES, type TransactionItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import type { FlowFilter } from './HeatmapView';
import { Ikon, TitleIkon } from './Ikon';
import { lazyPart } from './lazy';
import { Mascot } from './Mascot';
import type { SpendingMapHandle, SpendingMapMode } from './SpendingMap';
import { Card, Segmented, btnSecondary, fieldClass } from './ui';

const CATEGORIES: Record<FlowFilter, readonly string[]> = {
  all: ALL_CATEGORIES,
  income: INCOME_CATEGORIES,
  expense: EXPENSE_CATEGORIES,
};

const mapNote = 'flex h-full items-center justify-center bg-sunken text-sm text-ink-3';
const SpendingMap = lazyPart(() => import('./SpendingMap'), {
  waiting: <div className={mapNote}>Membuka peta...</div>,
  failed: <div className={mapNote}>Peta gagal dimuat. Periksa koneksi internet, lalu buka lagi tab ini.</div>,
});

export interface MapSelection {
  key: string;
  label: string;
  txIds: string[];
}

interface MapPanelProps {
  /** Sudah disaring menurut `flow` */
  transactions: TransactionItem[];
  flow: FlowFilter;
  selectedKey: string | null;
  onSelect: (selection: MapSelection | null) => void;
  onAddNew: () => void;
}

export function MapPanel({ transactions, flow, selectedKey, onSelect, onAddNew }: MapPanelProps) {
  const mapRef = useRef<SpendingMapHandle>(null);
  const [layer, setLayer] = useState<SpendingMapMode>('heat');
  const [categoryChoice, setCategory] = useState('');
  const category = CATEGORIES[flow].includes(categoryChoice) ? categoryChoice : '';

  const { places, unmapped, zones, hottest, totals, visits, priciest } = useMemo(() => {
    const mapped = computeMapPlaces(category ? transactions.filter((t) => t.category === category) : transactions);
    const income = mapped.places.filter((p) => p.type === 'income');
    const expense = mapped.places.filter((p) => p.type === 'expense');
    const incomeZones = computeMapZones(income);
    const expenseZones = computeMapZones(expense);
    // Sorotan membahas pengeluaran, kecuali yang tampil hanya pemasukan
    const main = expense.length > 0 ? expense : income;
    const sum = (list: typeof income) => list.reduce((total, p) => total + p.amount, 0);
    return {
      ...mapped,
      zones: [...expenseZones, ...incomeZones].sort((a, b) => b.share - a.share),
      hottest: expenseZones[0] ?? incomeZones[0],
      totals: { income: sum(income), expense: sum(expense) },
      visits: [...main].sort((a, b) => b.count - a.count || b.amount - a.amount)[0],
      priciest: main[0],
    };
  }, [transactions, category]);

  const cuan = hottest?.type === 'income';
  const zoneName = hottest && (hottest.places.length > 1 ? `Sekitar ${hottest.name}` : hottest.name);
  const rank = { income: 0, expense: 0 };
  const tile = 'min-w-0 rounded-xl border-2 border-line-strong bg-sunken/70 px-3.5 py-2.5';

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)]">
      <Card className="order-2 flex flex-col gap-3.5 sm:p-5 lg:order-1">
        <div className="flex items-end justify-between gap-3 border-b-2 border-line pb-1">
          <div className="min-w-0 pb-2">
            <h2 className="text-xl font-semibold text-ink">{cuan ? 'Zona paling cuan' : 'Zona paling membara'}<TitleIkon name={cuan ? 'cuan' : 'api'} /></h2>
            <p className="text-sm text-ink-2">
              {hottest
                ? `${zoneName}, ${hottest.share}% ${cuan ? 'pemasukan' : 'pengeluaran'} di peta`
                : 'Belum ada transaksi di peta'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-1">
          <select
            aria-label="Kategori di peta"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              onSelect(null);
            }}
            className={`${fieldClass} font-display`}
          >
            <option value="">Semua kategori</option>
            {CATEGORIES[flow].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <Segmented
            label="Tampilan peta"
            value={layer}
            onChange={setLayer}
            className="w-full *:flex-1"
            options={[
              { id: 'heat', label: 'Peta panas', icon: 'api' },
              { id: 'marker', label: 'Penanda toko', icon: 'pin' },
            ]}
          />
        </div>

        <dl className="grid grid-cols-2 gap-3">
          {flow !== 'expense' && (
            <div className={cn(tile, flow === 'income' && 'col-span-2')}>
              <dt className="text-sm text-ink-2">Masuk di peta</dt>
              <dd className="truncate font-display text-lg font-medium text-in tabular-nums">
                + {formatRupiah(totals.income, flow === 'all')}
              </dd>
            </div>
          )}
          {flow !== 'income' && (
            <div className={cn(tile, flow === 'expense' && 'col-span-2')}>
              <dt className="text-sm text-ink-2">Keluar di peta</dt>
              <dd className="truncate font-display text-lg font-medium text-out tabular-nums">
                - {formatRupiah(totals.expense, flow === 'all')}
              </dd>
            </div>
          )}
          <div className={tile}>
            <dt className="text-sm text-ink-2">Paling sering<TitleIkon name="kopi" /></dt>
            <dd className="truncate font-display font-medium text-ink">{visits?.merchant ?? 'Belum ada'}</dd>
            <dd className="text-sm text-ink-3">{visits ? `${visits.count}x ${cuan ? 'masuk' : 'bayar'}` : 'Catat dulu, yuk'}</dd>
          </div>
          <div className={tile}>
            <dt className="text-sm text-ink-2">{cuan ? 'Paling besar' : 'Paling mahal'}<TitleIkon name="tas" /></dt>
            <dd className="truncate font-display font-medium text-ink">{priciest?.merchant ?? 'Belum ada'}</dd>
            <dd className="text-sm text-ink-3">{priciest ? formatRupiah(priciest.amount, true) : 'Catat dulu, yuk'}</dd>
          </div>
        </dl>

        {places.length > 0 && (
          <ul className="max-h-64 min-h-40 flex-1 space-y-0.5 overflow-y-auto rounded-xl border-2 border-line-strong p-1.5 lg:basis-0">
            {places.map((p) => {
              rank[p.type] += 1;
              const income = p.type === 'income';
              const icon = rank[p.type] > 3 ? 'pin' : income ? 'cuan' : 'api';
              const key = `place:${p.key}`;
              const active = selectedKey === key;
              return (
                <li key={p.key}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      onSelect(active ? null : { key, label: p.merchant, txIds: p.txIds });
                      if (!active) mapRef.current?.flyTo(p);
                    }}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm ${
                      active ? 'bg-brand-soft' : 'hover:bg-sunken'
                    }`}
                  >
                    <Ikon name={icon} />
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                      {p.merchant} <span className="font-normal text-ink-3">({p.count}x)</span>
                    </span>
                    <span className={cn('shrink-0 font-bold tabular-nums', income ? 'text-in' : 'text-out')}>
                      {income ? '+ ' : '- '}
                      {formatRupiah(p.amount)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {unmapped.length > 0 && (
          <p className="text-xs text-ink-3">
            {unmapped.length} transaksi online atau tanpa lokasi tidak tampil di peta.
          </p>
        )}
        <button type="button" onClick={onAddNew} className={btnSecondary}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Catat di lokasi ini
        </button>
      </Card>

      <Card className="relative order-1 h-[min(68vh,520px)] overflow-hidden p-0 sm:p-0 lg:order-2 lg:h-[680px]">
        <SpendingMap
          ref={mapRef}
          places={places}
          zones={zones}
          mode={layer}
          focus={hottest}
          selectedKey={selectedKey}
          onSelect={onSelect}
        />
        {hottest && (
          <div className="pointer-events-none absolute right-2 bottom-0 flex items-end gap-1 sm:right-3">
            <p className="mb-8 hidden max-w-52 rounded-2xl rounded-br-sm border-2 border-edge bg-surface px-3 py-2 text-sm leading-snug font-semibold text-ink shadow-btn sm:block">
              {cuan
                ? `Asyik, cuan paling banyak datang dari ${hottest.name}!`
                : `Awas, daerah ${hottest.name} rawan bikin dompet bocor!`}
            </p>
            <Mascot pose="jelajah" className="h-24 sm:h-30" />
          </div>
        )}
      </Card>
    </div>
  );
}
