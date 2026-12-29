'use client';

import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDateId, formatRupiah, getTodayDateStr } from '@/lib/finance-utils';
import { computeNetWorthSeries, netOf, wealthValueAt, withNewValue } from '@/lib/insights';
import { BLUEPRINT_LIMITS, type TransactionItem, type WealthData, type WealthItem } from '@/lib/types';
import { TitleIkon } from './Ikon';
import { Mascot } from './Mascot';
import { Card, FitText, IconButton, Pill, SectionHeading, Segmented, btnPrimary, btnQuiet, btnSecondary, fieldClass, labelClass } from './ui';

interface NetWorthProps {
  transactions: TransactionItem[];
  wealth: WealthData;
  onChange: (next: WealthData) => void;
}

const digits = (value: string) => value.replace(/[^\d]/g, '').slice(0, 12);
const grouped = (value: string) => (value ? Number(value).toLocaleString('id-ID') : '');

function AmountForm({
  label,
  initial,
  onSave,
  onCancel,
}: {
  label: string;
  initial: number;
  onSave: (value: number) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(String(Math.max(0, initial)));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(Number(value || 0));
      }}
      className="flex items-center gap-1.5"
    >
      <input
        type="text"
        inputMode="numeric"
        autoFocus
        aria-label={label}
        value={grouped(value)}
        onChange={(e) => setValue(digits(e.target.value))}
        className={`${fieldClass} min-w-0 flex-1 font-semibold tabular-nums`}
      />
      <IconButton type="submit" aria-label="Simpan nilai" className="border-2 border-cta-edge bg-cta text-on-tint">
        <Check className="h-4 w-4" />
      </IconButton>
      <IconButton aria-label="Batal mengubah" onClick={onCancel}>
        <X className="h-4 w-4" />
      </IconButton>
    </form>
  );
}

export function NetWorth({ transactions, wealth, onChange }: NetWorthProps) {
  const today = getTodayDateStr();
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<WealthItem['kind']>('asset');
  const [name, setName] = useState('');
  const [value, setValue] = useState('');

  const series = useMemo(() => computeNetWorthSeries(transactions, wealth, 6, today), [transactions, wealth, today]);
  const now = series[series.length - 1];
  const change = now.net - series[series.length - 2].net;
  const assets = wealth.items.filter((i) => i.kind === 'asset');
  const debts = wealth.items.filter((i) => i.kind === 'debt');

  const saveItem = (item: WealthItem, next: number) => {
    onChange({ ...wealth, items: wealth.items.map((i) => (i.id === item.id ? withNewValue(i, next, today) : i)) });
    setEditing(null);
  };

  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(value || 0);
    if (!name.trim() || amount <= 0) return;
    onChange({
      ...wealth,
      items: [
        ...wealth.items,
        { id: `wealth-${Date.now()}`, name: name.trim(), kind, values: [{ date: today, value: amount }] },
      ],
    });
    setName('');
    setValue('');
    setAdding(false);
  };

  const row = (item: WealthItem) => (
    <li key={item.id} className="py-2.5">
      {editing === item.id ? (
        <AmountForm
          label={`Nilai ${item.name} sekarang`}
          initial={wealthValueAt(item, today)}
          onSave={(next) => saveItem(item, next)}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-ink">{item.name}</p>
            <p className="text-xs text-ink-3">per {formatDateId(item.values[item.values.length - 1].date)}</p>
          </div>
          <span className={`font-bold whitespace-nowrap tabular-nums ${item.kind === 'debt' ? 'text-out' : 'text-ink'}`}>
            {formatRupiah(wealthValueAt(item, today))}
          </span>
          <IconButton aria-label={`Ubah nilai ${item.name}`} onClick={() => setEditing(item.id)}>
            <Pencil className="h-4 w-4" />
          </IconButton>
          <IconButton
            tone="danger"
            aria-label={`Hapus ${item.name}`}
            onClick={() => onChange({ ...wealth, items: wealth.items.filter((i) => i.id !== item.id) })}
            className="-ml-2"
          >
            <Trash2 className="h-4 w-4" />
          </IconButton>
        </div>
      )}
    </li>
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <Card className="flex flex-col lg:col-span-7">
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold text-ink">Kekayaan bersih<TitleIkon name="permata" /></h2>
            <FitText max={42} className="mt-1 font-display leading-tight font-semibold text-ink">
              {formatRupiah(now.net)}
            </FitText>
            <Pill tone={change >= 0 ? 'in' : 'out'} className="mt-2 text-sm whitespace-normal">
              {change >= 0 ? 'Naik' : 'Turun'} {formatRupiah(Math.abs(change), true)} dari akhir bulan lalu
            </Pill>
          </div>
          <Mascot pose={now.net >= 0 ? 'investasi' : 'bokek'} className="h-28 shrink-0 sm:h-40" />
        </div>
        <div className="mt-5 h-64 lg:h-auto lg:min-h-64 lg:flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="label" tick={{ fill: 'var(--ink-3)', fontSize: 12 }} axisLine={false} tickLine={false} tickMargin={8} />
              <YAxis
                tickFormatter={(v: number) => formatRupiah(v, true).replace('Rp ', '').replace(',0', '')}
                tick={{ fill: 'var(--ink-3)', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              {series.some((p) => p.net < 0) && <ReferenceLine y={0} stroke="var(--line-strong)" />}
              <Tooltip
                formatter={(v) => [formatRupiah(Number(v)), 'Kekayaan bersih']}
                contentStyle={{ backgroundColor: 'var(--surface)', border: '2px solid var(--edge)', borderRadius: 10, color: 'var(--ink)', fontSize: 13 }}
                itemStyle={{ color: 'var(--ink)' }}
                labelStyle={{ color: 'var(--ink-3)', marginBottom: 4 }}
              />
              <Area
                type="monotone"
                dataKey="net"
                stroke="var(--chart-in)"
                strokeWidth={2.5}
                fill="var(--chart-in)"
                fillOpacity={0.16}
                dot={{ r: 4, fill: 'var(--chart-in)', stroke: 'var(--surface)', strokeWidth: 2 }}
                activeDot={{ r: 6 }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card className="lg:col-span-5">
        <SectionHeading
          title="Aset dan utang"
          description="Tersimpan di perangkat ini. Perubahan nilai ikut tergambar di grafik."
        />
        <h3 className="mt-4 flex items-baseline justify-between border-b-2 border-line pb-1.5 text-base font-semibold text-ink">
          Aset
          <span className="tabular-nums">{formatRupiah(now.cash + now.assets, true)}</span>
        </h3>
        <ul className="divide-y divide-line">
          <li className="py-2.5">
            {editing === 'cash' ? (
              <AmountForm
                label="Saldo tunai, rekening, dan e-wallet sekarang"
                initial={now.cash}
                onSave={(next) => {
                  // Saldo dibagi menjadi saldo awal + transaksi, jadi catatan baru langsung mengubahnya
                  onChange({ ...wealth, openingBalance: next - netOf(transactions, today) });
                  setEditing(null);
                }}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <div className="flex items-center gap-1">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">Tunai dan rekening</p>
                  <p className="text-xs text-ink-3">Ikut berubah tiap Anda mencatat</p>
                </div>
                <span className={`font-bold whitespace-nowrap tabular-nums ${now.cash < 0 ? 'text-out' : 'text-ink'}`}>
                  {formatRupiah(now.cash)}
                </span>
                <IconButton aria-label="Sesuaikan saldo tunai dan rekening" onClick={() => setEditing('cash')}>
                  <Pencil className="h-4 w-4" />
                </IconButton>
                <span className="w-7 max-sm:hidden" />
              </div>
            )}
          </li>
          {assets.map(row)}
        </ul>
        <h3 className="mt-4 flex items-baseline justify-between border-b-2 border-line pb-1.5 text-base font-semibold text-ink">
          Utang
          <span className="tabular-nums">{formatRupiah(now.debts, true)}</span>
        </h3>
        {debts.length === 0 ? (
          <p className="py-3 text-sm text-ink-3">Tidak ada utang tercatat. Mantap!</p>
        ) : (
          <ul className="divide-y divide-line">{debts.map(row)}</ul>
        )}

        {adding ? (
          <form onSubmit={addItem} className="mt-4 space-y-3 rounded-xl border-2 border-line-strong bg-sunken/60 p-4">
            <Segmented
              label="Jenis"
              value={kind}
              onChange={setKind}
              className="w-full *:flex-1"
              options={[
                { id: 'asset', label: 'Aset' },
                { id: 'debt', label: 'Utang' },
              ]}
            />
            <div>
              <label htmlFor="wealth-name" className={labelClass}>Nama</label>
              <input
                id="wealth-name"
                value={name}
                maxLength={BLUEPRINT_LIMITS.goalNameMax}
                onChange={(e) => setName(e.target.value)}
                placeholder={kind === 'asset' ? 'Misal: Emas 5 gram' : 'Misal: Cicilan motor'}
                className={fieldClass}
                required
              />
            </div>
            <div>
              <label htmlFor="wealth-value" className={labelClass}>{kind === 'asset' ? 'Nilai sekarang (Rp)' : 'Sisa utang (Rp)'}</label>
              <input
                id="wealth-value"
                inputMode="numeric"
                value={grouped(value)}
                onChange={(e) => setValue(digits(e.target.value))}
                placeholder="0"
                className={`${fieldClass} font-semibold tabular-nums`}
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAdding(false)} className={btnQuiet}>Batal</button>
              <button type="submit" className={btnPrimary}>Simpan</button>
            </div>
          </form>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={`${btnSecondary} mt-4 w-full`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah aset atau utang
          </button>
        )}
      </Card>
    </div>
  );
}
