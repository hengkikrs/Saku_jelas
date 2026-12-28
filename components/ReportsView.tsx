'use client';

import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Download, Printer } from 'lucide-react';
import {
  buildTransactionsCsv,
  computeCategoryBreakdown,
  computeMonthlyTrend,
  computePaymentMethodBreakdown,
  computeSummary,
  formatRupiah,
} from '@/lib/finance-utils';
import type { TransactionItem } from '@/lib/types';

const CHART_COLORS = [
  '#0F766E',
  '#E11D48',
  '#0284C7',
  '#D97706',
  '#475569',
  '#14B8A6',
  '#BE123C',
  '#64748B',
  '#0D9488',
];

interface ReportsViewProps {
  transactions: TransactionItem[];
  allTransactions: TransactionItem[];
}

export function ReportsView({ transactions, allTransactions }: ReportsViewProps) {
  const summary = useMemo(() => computeSummary(transactions), [transactions]);
  const trend = useMemo(
    () => computeMonthlyTrend(allTransactions),
    [allTransactions]
  );
  const categories = useMemo(
    () => computeCategoryBreakdown(transactions),
    [transactions]
  );
  const methods = useMemo(
    () => computePaymentMethodBreakdown(transactions),
    [transactions]
  );

  const handleExportCsv = () => {
    const csv = buildTransactionsCsv(transactions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sakujelas-laporan-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header action strip */}
      <section className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
        <div>
          <h2 className="text-lg font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
            Ringkasan Laporan Keuangan
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {summary.transactionCount} transaksi · Pemasukan{' '}
            <span className="font-mono tabular-nums text-teal-700 dark:text-teal-400">
              {formatRupiah(summary.totalIncome)}
            </span>{' '}
            · Pengeluaran{' '}
            <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
              {formatRupiah(summary.totalExpense)}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2.5 no-print">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-medium"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Laporan
          </button>
        </div>
      </section>

      {/* Monthly Comparison */}
      <section className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
            Tren Pemasukan vs Pengeluaran
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Pergerakan saldo bersih dari bulan ke bulan
          </p>
        </div>
        <div className="h-[280px] w-full">
          {trend.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-500">
              Belum ada data laporan bulanan.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trend} barGap={8}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E2E8F0"
                  className="dark:opacity-15"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#64748B', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => formatRupiah(v, true).replace('Rp ', '')}
                  tick={{ fill: '#64748B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  formatter={(v, name) => [
                    formatRupiah(Number(v)),
                    name === 'income' ? 'Pemasukan' : 'Pengeluaran',
                  ]}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: 'none',
                    borderRadius: '10px',
                    color: '#F8FAFC',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="income" name="income" fill="#0F766E" radius={[6, 6, 0, 0]} maxBarSize={42} />
                <Bar dataKey="expense" name="expense" fill="#E11D48" radius={[6, 6, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Category Breakdown + Payment Methods */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
            Pengeluaran per Kategori
          </h3>

          {categories.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Belum ada pengeluaran tercatat pada periode ini.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
              <div className="sm:col-span-5 h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categories}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={56}
                      outerRadius={88}
                      paddingAngle={2}
                    >
                      {categories.map((entry, idx) => (
                        <Cell
                          key={entry.category}
                          fill={CHART_COLORS[idx % CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => formatRupiah(Number(val))}
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: 'none',
                        borderRadius: '10px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="sm:col-span-7 space-y-2.5">
                {categories.map((cat, idx) => (
                  <div key={cat.category} className="flex items-center justify-between gap-3 text-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      <span className="truncate text-slate-800 dark:text-slate-200">
                        {cat.category}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-xs">
                      <span className="text-slate-500 dark:text-slate-400">{cat.percentage}%</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatRupiah(cat.amount)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
            Metode Pembayaran Terpopuler
          </h3>

          {methods.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Belum ada data metode pembayaran.
            </p>
          ) : (
            <div className="space-y-4">
              {methods.map((m) => (
                <div key={m.method} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {m.method}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {formatRupiah(m.amount)} · {m.percentage}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0F766E]"
                      style={{ width: `${Math.max(4, m.percentage)}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {m.count} kali transaksi
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
