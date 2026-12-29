'use client';

import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatRupiah, type MonthlyTrendPoint } from '@/lib/finance-utils';

/** Uang masuk dan keluar per bulan, dipakai di Ringkasan dan Laporan. */
export function CashflowChart({ data }: { data: MonthlyTrendPoint[] }) {
  if (data.length === 0) {
    return (
      <div className="flex h-full min-h-40 items-center justify-center text-center text-sm text-ink-3">
        Belum ada arus kas. Catat transaksi pertama untuk melihat grafiknya.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex gap-5 text-sm text-ink-2">
        <span className="inline-flex items-center gap-2">
          <span className="h-3 w-3 rounded-[3px] bg-(--chart-in)" />
          Masuk
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-3 w-3 rounded-[3px] bg-out-fill" />
          Keluar
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis
              dataKey="label"
              tick={{ fill: 'var(--ink-3)', fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              tickMargin={8}
            />
            <YAxis
              tickFormatter={(v: number) => formatRupiah(v, true).replace('Rp ', '')}
              tick={{ fill: 'var(--ink-3)', fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              width={52}
            />
            <Tooltip
              cursor={{ fill: 'var(--sunken-strong)', opacity: 0.6 }}
              formatter={(value, name) => [
                formatRupiah(Number(value)),
                name === 'income' ? 'Masuk' : 'Keluar',
              ]}
              contentStyle={{
                backgroundColor: 'var(--surface)',
                border: '1px solid var(--line-strong)',
                borderRadius: 10,
                color: 'var(--ink)',
                fontSize: 13,
              }}
              itemStyle={{ color: 'var(--ink)' }}
              labelStyle={{ color: 'var(--ink-3)', marginBottom: 4 }}
            />
            <Bar
              dataKey="income"
              fill="var(--chart-in)"
              radius={[4, 4, 0, 0]}
              maxBarSize={32}
              isAnimationActive={false}
            />
            <Bar
              dataKey="expense"
              fill="var(--out-fill)"
              radius={[4, 4, 0, 0]}
              maxBarSize={32}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
