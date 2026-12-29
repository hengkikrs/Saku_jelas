'use client';

import React, { useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Flame, MapPin, Plus } from 'lucide-react';
import { formatRupiah } from '@/lib/finance-utils';
import { computeMapPlaces, computeMapZones } from '@/lib/geo';
import { EXPENSE_CATEGORIES, type TransactionItem } from '@/lib/types';
import { Mascot } from './Mascot';
import type { SpendingMapHandle, SpendingMapMode } from './SpendingMap';
import { Card, Emoji, Segmented, btnSecondary, categoryStyle, fieldClass } from './ui';

const SpendingMap = dynamic(() => import('./SpendingMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center bg-sunken text-sm text-ink-3">Membuka peta...</div>
  ),
});

export interface MapSelection {
  key: string;
  label: string;
  txIds: string[];
}

interface MapPanelProps {
  transactions: TransactionItem[];
  selectedKey: string | null;
  onSelect: (selection: MapSelection | null) => void;
  onAddNew: () => void;
}

export function MapPanel({ transactions, selectedKey, onSelect, onAddNew }: MapPanelProps) {
  const mapRef = useRef<SpendingMapHandle>(null);
  const [layer, setLayer] = useState<SpendingMapMode>('heat');
  const [category, setCategory] = useState('');

  const { places, zones, unmapped, total, visits, priciest, count } = useMemo(() => {
    const list = category ? transactions.filter((t) => t.category === category) : transactions;
    const mapped = computeMapPlaces(list);
    return {
      ...mapped,
      zones: computeMapZones(mapped.places),
      total: mapped.places.reduce((sum, p) => sum + p.amount, 0),
      visits: [...mapped.places].sort((a, b) => b.count - a.count || b.amount - a.amount)[0],
      priciest: mapped.places[0],
      count: mapped.places.length,
    };
  }, [transactions, category]);

  const hottest = zones[0];
  const zoneName = hottest && (hottest.places.length > 1 ? `Sekitar ${hottest.name}` : hottest.name);
  const tile = 'min-w-0 rounded-xl border-2 border-line-strong bg-sunken/70 px-3.5 py-2.5';

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)]">
      <Card className="order-2 flex flex-col gap-3.5 sm:p-5 lg:order-1">
        <div className="flex items-end justify-between gap-3 border-b-2 border-line pb-1">
          <div className="min-w-0 pb-2">
            <h2 className="text-xl font-semibold text-ink">Zona paling membara<Emoji>🔥</Emoji></h2>
            <p className="text-sm text-ink-2">
              {hottest ? `${zoneName}, ${hottest.share}% pengeluaran di peta` : 'Belum ada pengeluaran di peta'}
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
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {categoryStyle(c).emoji} {c}
              </option>
            ))}
          </select>
          <Segmented
            label="Tampilan peta"
            value={layer}
            onChange={setLayer}
            className="w-full *:flex-1"
            options={[
              { id: 'heat', label: 'Peta panas', icon: Flame },
              { id: 'marker', label: 'Penanda toko', icon: MapPin },
            ]}
          />
        </div>

        <dl className="grid grid-cols-2 gap-3">
          <div className={`${tile} col-span-2`}>
            <dt className="text-sm text-ink-2">Total pengeluaran di peta</dt>
            <dd className="font-display text-lg font-medium text-ink tabular-nums">
              {formatRupiah(total)} <span className="text-ink-3">/ {count} tempat</span>
            </dd>
          </div>
          <div className={tile}>
            <dt className="text-sm text-ink-2">Paling sering<Emoji>☕</Emoji></dt>
            <dd className="truncate font-display font-medium text-ink">{visits?.merchant ?? 'Belum ada'}</dd>
            <dd className="text-sm text-ink-3">{visits ? `${visits.count}x bayar` : 'Catat dulu, yuk'}</dd>
          </div>
          <div className={tile}>
            <dt className="text-sm text-ink-2">Paling mahal<Emoji>🛍️</Emoji></dt>
            <dd className="truncate font-display font-medium text-ink">{priciest?.merchant ?? 'Belum ada'}</dd>
            <dd className="text-sm text-ink-3">{priciest ? formatRupiah(priciest.amount, true) : 'Catat dulu, yuk'}</dd>
          </div>
        </dl>

        {places.length > 0 && (
          <ul className="max-h-64 min-h-40 flex-1 space-y-0.5 overflow-y-auto rounded-xl border-2 border-line-strong p-1.5 lg:basis-0">
            {places.map((p, i) => {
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
                    className={`flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${
                      active ? 'bg-brand-soft' : 'hover:bg-sunken'
                    }`}
                  >
                    <span aria-hidden="true">{i < 3 ? '🔥' : '📍'}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink">
                      {p.merchant} <span className="font-normal text-ink-3">({p.count}x)</span>
                    </span>
                    <span className="shrink-0 font-bold text-ink tabular-nums">{formatRupiah(p.amount)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {unmapped.length > 0 && (
          <p className="text-xs text-ink-3">
            {unmapped.length} transaksi daring atau tanpa lokasi tidak tampil di peta.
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
          selectedKey={selectedKey}
          onSelect={onSelect}
        />
        {hottest && (
          <div className="pointer-events-none absolute right-2 bottom-0 flex items-end gap-1 sm:right-3">
            <p className="mb-8 hidden max-w-52 rounded-2xl rounded-br-sm border-2 border-edge bg-surface px-3 py-2 text-sm leading-snug font-semibold text-ink shadow-btn sm:block">
              Awas, daerah {hottest.name} rawan bikin dompet bocor!
            </p>
            <Mascot pose="jelajah" className="h-24 sm:h-30" />
          </div>
        )}
      </Card>
    </div>
  );
}
