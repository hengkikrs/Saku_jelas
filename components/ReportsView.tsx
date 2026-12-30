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
  periodText,
  untilToday,
} from '@/lib/finance-utils';
import { savedAmount } from '@/lib/accounts';
import type { PeriodFilter, TransactionItem, TransferItem, WealthData } from '@/lib/types';
import { cn, downloadText } from '@/lib/utils';
import { CashflowChart } from './CashflowChart';
import { CategoryDonut } from './CategoryDonut';
import { FlowCalendar } from './FlowCalendar';
import { Ikon, TitleIkon } from './Ikon';
import { MoneySankey } from './MoneySankey';
import { MoneyType } from './MoneyType';
import { NetWorth } from './NetWorth';
import { useStore } from './StoreProvider';
import { Card, Pill, ProgressBar, SectionHeading, btnPrimary, btnSecondary } from './ui';

interface ReportsViewProps {
  transactions: TransactionItem[];
  allTransactions: TransactionItem[];
  period: PeriodFilter;
  transfers: TransferItem[];
  section: ReportSection;
  onSectionChange: (next: ReportSection) => void;
  wealth: WealthData;
  onWealthChange: (next: WealthData) => void;
  onOpenDay: (date: string) => void;
  onManageAccounts: () => void;
  onManagePockets: () => void;
}

export type ReportSection = 'summary' | 'calendar' | 'flow' | 'worth' | 'type';

/** Di ponsel hanya kata pertamanya yang tampil, supaya kelimanya muat sebaris */
const SECTIONS: { id: ReportSection; label: string; rest?: string }[] = [
  { id: 'summary', label: 'Ringkasan' },
  { id: 'calendar', label: 'Kalender' },
  { id: 'flow', label: 'Aliran', rest: ' uang' },
  { id: 'worth', label: 'Kekayaan', rest: ' bersih' },
  { id: 'type', label: 'Tipe', rest: ' keuangan' },
];

export function ReportsView({
  transactions,
  allTransactions,
  period,
  transfers,
  section,
  onSectionChange,
  wealth,
  onWealthChange,
  onOpenDay,
  onManageAccounts,
  onManagePockets,
}: ReportsViewProps) {
  const { categories: book, goals } = useStore();
  const summary = useMemo(() => computeSummary(transactions), [transactions]);
  const trend = useMemo(
    () => computeMonthlyTrend(untilToday(allTransactions)),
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

  const handleExportCsv = () =>
    downloadText('cuanchill-laporan', 'csv', buildTransactionsCsv(transactions, { ...wealth, goals }, transfers, book.name));

  const saved = savedAmount(transfers);
  const ofIncome = (amount: number) =>
    amount > 0 && summary.totalIncome > 0 && `${Math.round((amount / summary.totalIncome) * 100) || '<1'}% dari uang masuk`;
  const totals = [
    { label: 'Masuk', icon: 'gaji' as const, value: formatRupiah(summary.totalIncome), tone: 'in' as const },
    { label: 'Keluar', icon: 'tas' as const, value: formatRupiah(summary.totalExpense), tone: 'out' as const },
    {
      label: 'Sisa',
      icon: 'dompet' as const,
      value: formatRupiah(summary.netBalance),
      note: ofIncome(summary.netBalance),
      tone: summary.netBalance >= 0 ? ('plain' as const) : ('out' as const),
    },
    {
      label: 'Ditabung',
      icon: 'celeng' as const,
      value: formatRupiah(saved),
      note: saved === 0 ? 'Belum ada setoran kantong' : ofIncome(saved),
      tone: saved >= 0 ? ('warn' as const) : ('out' as const),
    },
  ];

  return (
    <div className="space-y-6">
      <div role="group" aria-label="Bagian laporan" className="no-print flex border-b-2 border-line sm:gap-6">
        {SECTIONS.map(({ id, label, rest = '' }) => (
          <button
            key={id}
            type="button"
            aria-label={label + rest}
            aria-pressed={section === id}
            onClick={() => onSectionChange(id)}
            className={cn(
              '-mb-0.5 border-b-[3px] py-2 font-display text-[13px] whitespace-nowrap transition-colors max-sm:flex-auto min-[360px]:text-sm sm:text-base',
              section === id ? 'border-brand-ink font-medium text-ink' : 'border-transparent text-ink-3 hover:text-ink'
            )}
          >
            {label}
            <span className="max-sm:hidden">{rest}</span>
          </button>
        ))}
      </div>
      {section === 'calendar' && <FlowCalendar transactions={allTransactions} onOpenDay={onOpenDay} />}
      {section === 'flow' && <MoneySankey transactions={transactions} />}
      {section === 'worth' && (
        <NetWorth
          transactions={allTransactions}
          wealth={wealth}
          onChange={onWealthChange}
          onManageAccounts={onManageAccounts}
          onManagePockets={onManagePockets}
        />
      )}
      {section === 'type' && <MoneyType />}
      {section === 'summary' && (
        <>
      <Card>
        <SectionHeading
          title={<>Ringkasan periode ini<TitleIkon name="hitung" /></>}
          description={`${summary.transactionCount} transaksi, ${periodText(period)}`}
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
        <dl className="mt-5 grid gap-x-8 gap-y-4 border-t-2 border-line pt-5 sm:grid-cols-2 xl:grid-cols-4">
          {totals.map((t) => (
            <div key={t.label} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:block">
              <dt className="flex items-center gap-2 text-[15px] text-ink-2">
                <Ikon name={t.icon} className="h-9 w-9" />
                {t.label}
              </dt>
              <dd className="sm:mt-1.5">
                <Pill tone={t.tone} className="font-display text-lg font-medium sm:text-xl lg:px-4 lg:text-2xl">
                  {t.value}
                </Pill>
                {t.note && <p className="mt-1 text-right text-sm text-ink-3 tabular-nums sm:text-left">{t.note}</p>}
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card>
        <SectionHeading
          title={<>Masuk dan keluar per bulan<TitleIkon name="grafik" /></>}
          description="Seluruh catatan, tidak mengikuti filter periode"
          className="mb-4"
        />
        <div className="h-[320px]">
          <CashflowChart data={trend} />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="flex flex-col lg:col-span-7">
          <SectionHeading
            title={<>Pengeluaran per kategori<TitleIkon name="donat" /></>}
            description={categories.length > 0 && `Total ${formatRupiah(summary.totalExpense)}`}
            className="mb-5"
          />
          {categories.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink-3">
              Belum ada pengeluaran pada periode ini.
            </p>
          ) : (
            <CategoryDonut data={categories} className="flex-1 sm:flex-row sm:gap-8" />
          )}
        </Card>

        <Card className="lg:col-span-5">
          <SectionHeading title={<>Metode pembayaran<TitleIkon name="kartu" /></>} className="mb-5" />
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
                    {m.percentage === 0 ? '<1' : m.percentage}% dari pengeluaran, {m.count} transaksi
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
        </>
      )}
    </div>
  );
}
