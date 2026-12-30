'use client';

import React, { useId, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { formatRupiah } from '@/lib/finance-utils';
import { itemsTotal, type ItemList } from '@/lib/receipt-sums';
import { BLUEPRINT_LIMITS, type OcrLineItem } from '@/lib/types';
import { cn } from '@/lib/utils';
import { IconButton, fieldClass, labelClass, linkButton } from './ui';

const digits = (text: string, max: number) => Number(text.replace(/[^\d]/g, '').slice(0, max));
const grouped = (value: number) => (value ? value.toLocaleString('id-ID') : '');
const small = 'px-2.5 py-1.5';

/** Rincian barang yang bisa dibetulkan. Totalnya ikut berubah selama sebelumnya memang cocok. */
export function ItemsEditor({
  value,
  onChange,
  total,
  onTotalChange,
  disabled = false,
}: {
  value: ItemList;
  onChange: (next: ItemList) => void;
  /** Total bayar di form */
  total: number;
  onTotalChange: (total: number) => void;
  disabled?: boolean;
}) {
  const id = useId();
  /** Baris yang baru ditambahkan langsung siap diketik */
  const [added, setAdded] = useState(-1);
  const { items } = value;
  const counted = itemsTotal(value);
  const gap = counted - total;

  const change = (next: ItemList) => {
    onChange(next);
    const sum = itemsTotal(next);
    if (sum > 0 && (total === 0 || gap === 0)) onTotalChange(sum);
  };
  const edit = (at: number, patch: Partial<OcrLineItem>) =>
    change({ ...value, items: items.map((item, i) => (i === at ? { ...item, ...patch } : item)) });

  const add = () => {
    setAdded(items.length);
    onChange({ ...value, items: [...items, { name: '', qty: 1, price: 0 }] });
  };

  return (
    <fieldset disabled={disabled} className="space-y-3">
      <legend className={cn(labelClass, 'mb-1')}>Rincian barang{items.length > 0 && ` (${items.length})`}</legend>
      <div className="overflow-hidden rounded-xl border-2 border-line-strong">
        {items.length === 0 ? (
          <p className="bg-sunken/60 px-3.5 py-3 text-sm text-ink-3">Belum ada barang yang tercatat.</p>
        ) : (
          <>
            <div
              aria-hidden="true"
              className="hidden grid-cols-[minmax(0,1fr)_4rem_8rem_2.25rem] gap-2 bg-sunken px-3 py-1.5 text-xs font-bold text-ink-3 sm:grid"
            >
              <span>Nama</span>
              <span>Jumlah</span>
              <span>Harga</span>
            </div>
            <ul className="divide-y divide-line">
              {items.map((item, at) => {
                const name = item.name.trim() || `barang ke-${at + 1}`;
                return (
                  <li
                    // Barisnya tidak punya id sendiri, dan isinya selalu datang dari `value`
                    key={at}
                    className="grid grid-cols-[4rem_minmax(0,1fr)_2.25rem] items-center gap-2 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_4rem_8rem_2.25rem]"
                  >
                    <input
                      type="text"
                      autoFocus={at === added}
                      aria-label={`Nama barang ke-${at + 1}`}
                      value={item.name}
                      maxLength={BLUEPRINT_LIMITS.titleMax}
                      onChange={(e) => edit(at, { name: e.target.value })}
                      placeholder="Nama barang"
                      className={cn(fieldClass, small, 'max-sm:col-span-3')}
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`Jumlah ${name}`}
                      value={item.qty || ''}
                      onChange={(e) => edit(at, { qty: digits(e.target.value, 3) })}
                      onBlur={() => item.qty || edit(at, { qty: 1 })}
                      className={cn(fieldClass, small, 'text-center tabular-nums')}
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`Harga ${name}`}
                      value={grouped(item.price)}
                      onChange={(e) => edit(at, { price: digits(e.target.value, 10) })}
                      placeholder="0"
                      className={cn(fieldClass, small, 'text-right font-semibold tabular-nums')}
                    />
                    <IconButton
                      tone="danger"
                      aria-label={`Hapus ${name}`}
                      onClick={() => change({ ...value, items: items.filter((_, i) => i !== at) })}
                    >
                      <X className="h-4 w-4" />
                    </IconButton>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <div className="border-t border-line px-3 py-2">
          <button type="button" onClick={add} disabled={disabled} className={linkButton}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah barang
          </button>
        </div>
      </div>

      {(items.length > 0 || value.discount > 0 || value.tax > 0) && (
        <>
          <p className="text-xs text-ink-3">Harga adalah jumlah untuk baris itu, bukan harga satuan.</p>
          <div className="grid grid-cols-2 gap-4">
            {(
              [
                ['discount', 'Diskon (Rp)'],
                ['tax', 'Pajak dan layanan (Rp)'],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="flex flex-col justify-end">
                <label htmlFor={`${id}-${key}`} className={labelClass}>
                  {label}
                </label>
                <input
                  id={`${id}-${key}`}
                  type="text"
                  inputMode="numeric"
                  value={grouped(value[key])}
                  onChange={(e) => change({ ...value, [key]: digits(e.target.value, 10) })}
                  placeholder="0"
                  className={cn(fieldClass, 'tabular-nums')}
                />
              </div>
            ))}
          </div>
          <div
            role="status"
            className={cn(
              'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl px-3.5 py-2.5 text-sm',
              gap === 0 ? 'bg-sunken text-ink-2' : 'bg-warn-soft text-warn'
            )}
          >
            <span>
              Hitungan barang <strong className="tabular-nums">{formatRupiah(counted)}</strong>
              {gap === 0
                ? ', cocok dengan total.'
                : `, ${gap > 0 ? 'lebih' : 'kurang'} ${formatRupiah(Math.abs(gap))} dari total.`}
            </span>
            {gap !== 0 && counted > 0 && (
              <button type="button" onClick={() => onTotalChange(counted)} className={linkButton}>
                Pakai hitungan ini
              </button>
            )}
          </div>
        </>
      )}
    </fieldset>
  );
}

/** Rincian yang sudah tersimpan, hanya untuk dibaca. */
export function ItemsTable({ list: { items, discount, tax } }: { list: ItemList }) {
  const row = (key: React.Key, name: string, amount: number) => (
    <li key={key} className="flex justify-between gap-4 px-3 py-2">
      <span className="min-w-0 wrap-anywhere text-ink">{name}</span>
      <span className="font-semibold whitespace-nowrap text-ink tabular-nums">{formatRupiah(amount)}</span>
    </li>
  );
  return (
    <ul className="divide-y divide-line rounded-lg bg-sunken">
      {items.map((item, at) => row(at, item.qty > 1 ? `${item.qty}x ${item.name}` : item.name, item.price))}
      {discount > 0 && row('diskon', 'Diskon', -discount)}
      {tax > 0 && row('pajak', 'Pajak dan layanan', tax)}
    </ul>
  );
}
