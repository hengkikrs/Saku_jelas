'use client';

import React from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { formatRupiah, type CategoryBreakdownItem } from '@/lib/finance-utils';
import { cn } from '@/lib/utils';
import { Ikon } from './Ikon';
import { useStore } from './StoreProvider';

/**
 * Porsi pengeluaran per kategori. Nama, nominal, dan persentase selalu tertulis di
 * daftar, jadi warna bukan satu-satunya penanda. Di kartu sempit nominalnya turun ke bawah nama.
 */
export function CategoryDonut({
  data,
  className,
}: {
  data: CategoryBreakdownItem[];
  className?: string;
}) {
  const { categories } = useStore();
  return (
    <div className={cn('flex flex-col items-center gap-5', className)}>
      <div className="h-[190px] w-[190px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data.map((c) => ({ ...c, name: categories.name(c.category) }))}
              dataKey="amount"
              nameKey="name"
              innerRadius={46}
              outerRadius={90}
              startAngle={90}
              endAngle={-270}
              stroke="var(--donut-line)"
              strokeWidth={2}
              isAnimationActive={false}
            >
              {data.map((c) => (
                <Cell key={c.category} fill={categories.style(c.category).color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value) => formatRupiah(Number(value))}
              contentStyle={{
                backgroundColor: 'var(--surface)',
                border: '2px solid var(--edge)',
                borderRadius: 10,
                fontSize: 13,
              }}
              itemStyle={{ color: 'var(--ink)' }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="@container w-full min-w-0 flex-1 space-y-2">
        {data.map((c) => {
          const { color, icon } = categories.style(c.category);
          return (
            <li key={c.category} className="flex items-center gap-2.5 text-[15px]">
              <span
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 rounded-[4px] border border-(--donut-line)"
                style={{ backgroundColor: color }}
              />
              <Ikon name={icon} className="-my-1 -mr-0.5" />
              <span className="min-w-0 flex-1 leading-snug @sm:flex @sm:items-center @sm:justify-between @sm:gap-3">
                <span className="block truncate text-ink">{categories.name(c.category)}</span>
                <span className="block shrink-0 text-sm text-ink-2 tabular-nums">{formatRupiah(c.amount)}</span>
              </span>
              <span className="w-10 shrink-0 text-right font-extrabold text-ink tabular-nums">
                {c.percentage === 0 ? '<1' : c.percentage}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
