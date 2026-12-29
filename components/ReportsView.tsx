'use client';

import React, { useMemo } from 'react';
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
import { CashflowChart } from './CashflowChart';
import { Card, CategoryIcon, ProgressBar, SectionHeading, btnPrimary, btnSecondary } from './ui';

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

  const totals = [
    { label: 'Masuk', value: formatRupiah(summary.totalIncome), tone: 'text-in' },
    { label: 'Keluar', value: formatRupiah(summary.totalExpense), tone: 'text-out' },
    {
      label: 'Selisih',
      value: formatRupiah(summary.netBalance),
      tone: summary.netBalance >= 0 ? 'text-ink' : 'text-out',
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <SectionHeading
          title="Ringkasan periode ini"
          description={`${summary.transactionCount} transaksi tercatat`}
          action={
            <div className="no-print flex flex-wrap gap-2">
              <button type="button" onClick={handleExportCsv} className={btnSecondary}>
                <Download className="h-4 w-4" />
                Unduh CSV
              </button>
              <button type="button" onClick={() => window.print()} className={btnPrimary}>
                <Printer className="h-4 w-4" />
                Cetak
              </button>
            </div>
          }
        />
        <dl className="mt-5 grid gap-x-8 gap-y-4 border-t border-line pt-5 sm:grid-cols-3">
          {totals.map((t) => (
            <div key={t.label} className="flex items-baseline justify-between gap-3 sm:block">
              <dt className="text-sm text-ink-3">{t.label}</dt>
              <dd className={`text-xl font-bold tabular-nums sm:mt-0.5 sm:text-2xl ${t.tone}`}>
                {t.value}
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card>
        <SectionHeading
          title="Masuk dan keluar per bulan"
          description="Seluruh catatan, tidak mengikuti filter periode"
          className="mb-4"
        />
        <div className="h-[320px]">
          <CashflowChart data={trend} />
        </div>
      </Card>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <SectionHeading title="Pengeluaran per kategori" className="mb-5" />
          {categories.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink-3">
              Belum ada pengeluaran pada periode ini.
            </p>
          ) : (
            <ul className="space-y-4">
              {categories.map((cat) => (
                <li key={cat.category} className="flex items-center gap-3">
                  <CategoryIcon category={cat.category} />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate font-semibold text-ink">{cat.category}</span>
                      <span className="shrink-0 tabular-nums">
                        <span className="font-bold text-ink">{formatRupiah(cat.amount)}</span>
                        <span className="ml-2 inline-block w-9 text-right text-ink-3">
                          {cat.percentage}%
                        </span>
                      </span>
                    </div>
                    <ProgressBar value={cat.percentage} label={`Porsi ${cat.category}`} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-5">
          <SectionHeading title="Metode pembayaran" className="mb-5" />
          {methods.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink-3">
              Belum ada pembayaran pada periode ini.
            </p>
          ) : (
            <ul className="space-y-5">
              {methods.map((m) => (
                <li key={m.method} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate font-semibold text-ink">{m.method}</span>
                    <span className="shrink-0 font-bold text-ink tabular-nums">
                      {formatRupiah(m.amount)}
                    </span>
                  </div>
                  <ProgressBar value={m.percentage} label={`Porsi ${m.method}`} />
                  <p className="text-xs text-ink-3 tabular-nums">
                    {m.percentage}% dari pengeluaran, {m.count} transaksi
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
