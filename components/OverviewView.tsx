'use client';

import React, { useMemo } from 'react';
import { ChevronRight, Plus, ScanLine } from 'lucide-react';
import {
  computeBudgetStatuses,
  computeCategoryBreakdown,
  computeDistrictHeatmap,
  computeMonthlyTrend,
  computeSummary,
  formatRupiah,
  getCurrentMonthKey,
} from '@/lib/finance-utils';
import type { AppTab, BudgetItem, TransactionItem } from '@/lib/types';
import { CashflowChart } from './CashflowChart';
import { CategoryDonut } from './CategoryDonut';
import { Mascot } from './Mascot';
import {
  Card,
  Emoji,
  FitText,
  ProgressBar,
  SectionHeading,
  TONE_TEXT,
  TransactionRow,
  btnPrimary,
  btnQuiet,
  btnSecondary,
  heatClass,
  linkButton,
} from './ui';

interface OverviewViewProps {
  transactions: TransactionItem[];
  allTransactions: TransactionItem[];
  budgets: BudgetItem[];
  onNavigate: (tab: AppTab) => void;
  onAddNew: () => void;
  onEdit: (tx: TransactionItem) => void;
  onDelete: (id: string) => void;
  onImportDemo?: () => void;
  isCloudEmpty?: boolean;
}

/** Kartu angka berwarna: teksnya selalu gelap agar kontras di kedua mode. */
function TintCard({
  label,
  value,
  note,
  emoji,
  className,
  children,
}: {
  label: string;
  value: string;
  note: string;
  emoji: string;
  className: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={`min-w-0 rounded-2xl border-2 p-4 text-on-tint shadow-card sm:px-5 ${className}`}>
      <div className="flex items-start justify-between gap-2">
        <dt className="font-display text-[17px]">{label}</dt>
        <span aria-hidden="true" className="text-3xl leading-none">
          {emoji}
        </span>
      </div>
      <dd className="mt-1 font-display leading-tight font-semibold">
        <FitText max={27}>{value}</FitText>
      </dd>
      {children}
      <dd className="mt-2.5 w-fit max-w-full truncate rounded-full bg-white/50 px-3 py-0.5 text-sm font-semibold sm:text-xs xl:text-sm">
        {note}
      </dd>
    </div>
  );
}

export function OverviewView({
  transactions,
  allTransactions,
  budgets,
  onNavigate,
  onAddNew,
  onEdit,
  onDelete,
  onImportDemo,
  isCloudEmpty,
}: OverviewViewProps) {
  const summary = useMemo(() => computeSummary(transactions), [transactions]);
  const categories = useMemo(
    () => computeCategoryBreakdown(transactions),
    [transactions]
  );
  const monthlyTrend = useMemo(
    () => computeMonthlyTrend(allTransactions).slice(-6),
    [allTransactions]
  );
  // Lima terbesar tampil sendiri, sisanya digabung agar donat tetap terbaca
  const donutData = useMemo(() => {
    if (categories.length <= 6) return categories;
    const top = categories.filter((c) => c.category !== 'Lainnya').slice(0, 5);
    const rest = categories.filter((c) => !top.includes(c));
    return [
      ...top,
      {
        category: 'Lainnya' as const,
        amount: rest.reduce((sum, c) => sum + c.amount, 0),
        percentage: Math.max(0, 100 - top.reduce((sum, c) => sum + c.percentage, 0)),
        count: rest.reduce((sum, c) => sum + c.count, 0),
      },
    ];
  }, [categories]);
  const districts = useMemo(
    () => computeDistrictHeatmap(transactions).filter((d) => d.amount > 0).slice(0, 6),
    [transactions]
  );
  const budgetStatuses = useMemo(
    () => computeBudgetStatuses(budgets, allTransactions, getCurrentMonthKey()).slice(0, 4),
    [budgets, allTransactions]
  );
  const recentTx = useMemo(() => transactions.slice(0, 7), [transactions]);

  if (isCloudEmpty) {
    return (
      <Card className="mx-auto mt-6 max-w-2xl space-y-6 text-center sm:p-12">
        <Mascot pose="nabung" className="mx-auto h-48" />
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-balance text-ink">Saku Anda masih kosong</h2>
          <p className="mx-auto max-w-lg leading-relaxed text-ink-2">
            Catat transaksi pertama, pindai foto struk belanja, atau muat contoh transaksi untuk
            melihat cara kerja peta pengeluaran.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={onAddNew} className={btnPrimary}>
            <Plus className="h-4 w-4" />
            Catat transaksi
          </button>
          <button type="button" onClick={() => onNavigate('ocr')} className={btnSecondary}>
            <ScanLine className="h-4 w-4" />
            Pindai struk
          </button>
          {onImportDemo && (
            <button type="button" onClick={onImportDemo} className={btnQuiet}>
              Muat 10 transaksi contoh
            </button>
          )}
        </div>
      </Card>
    );
  }

  const savingsNote =
    summary.savingsRate >= 20
      ? 'Di atas target 20%'
      : summary.savingsRate >= 0
        ? 'Di bawah target 20%'
        : 'Belum ada sisa';
  const pose = summary.netBalance < 0 ? 'bokek' : summary.savingsRate >= 20 ? 'santai' : 'mikir';
  const mood =
    summary.netBalance < 0
      ? 'Pengeluaran melebihi pemasukan. Cek kategori terbesarnya.'
      : summary.savingsRate >= 20
        ? 'Santai, pengeluaran masih terkendali.'
        : 'Masih aman, tapi sisanya tipis.';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <Card className="flex items-center gap-4 py-4 sm:gap-6 sm:py-4">
            <Mascot pose={pose} className="h-28 shrink-0 sm:-my-1 sm:h-40" />
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-medium text-ink-2 sm:text-xl">Isi saku periode ini</h2>
              <FitText max={42} className="font-display leading-tight font-semibold text-ink">
                {formatRupiah(summary.netBalance)}
              </FitText>
              <p className="mt-0.5 text-sm text-ink-2 sm:text-base">{mood}</p>
            </div>
          </Card>

          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:gap-5">
            <TintCard
              label="Masuk"
              value={formatRupiah(summary.totalIncome)}
              note={`dari ${summary.transactionCount - summary.expenseCount} transaksi`}
              emoji="👛"
              className="border-sage-edge bg-sage"
            />
            <TintCard
              label="Keluar"
              value={formatRupiah(summary.totalExpense)}
              note={`${formatRupiah(summary.avgDailyExpense, true)} per hari aktif`}
              emoji="🛍️"
              className="border-terra-edge bg-terra"
            />
            <TintCard
              label="Ditabung"
              value={`${summary.savingsRate}%`}
              note={savingsNote}
              emoji="🐷"
              className="border-cta-edge bg-cta"
            />
          </dl>

          <Card className="flex flex-1 flex-col overflow-hidden p-0 sm:p-0">
            <SectionHeading
              title={<>Transaksi terbaru<Emoji>📝</Emoji></>}
              className="px-4 pt-5 pb-3 sm:px-6"
              action={
                <button type="button" onClick={() => onNavigate('transactions')} className={linkButton}>
                  Lihat semua
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              }
            />
            {recentTx.length === 0 ? (
              <p className="p-8 text-center text-sm text-ink-3">Belum ada transaksi pada periode ini.</p>
            ) : (
              <ul className="grid flex-1 auto-rows-fr grid-cols-1 divide-y divide-line border-t border-line">
                {recentTx.map((tx) => (
                  <TransactionRow key={tx.id} tx={tx} onEdit={onEdit} onDelete={onDelete} />
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <SectionHeading
              title={
                <>
                  Ke mana uang pergi
                  <Emoji>🍩</Emoji>
                </>
              }
              className="mb-4"
            />
            {donutData.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-3">
                Belum ada pengeluaran pada periode ini.
              </p>
            ) : (
              <CategoryDonut data={donutData} />
            )}
          </Card>

          <Card>
            <SectionHeading
              title={<>Anggaran bulan ini<Emoji>🎯</Emoji></>}
              className="mb-5"
              action={
                <button type="button" onClick={() => onNavigate('budgets')} className={linkButton}>
                  Kelola
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              }
            />
            {budgetStatuses.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink-3">
                Belum ada batas anggaran. Pilih Kelola untuk mengaturnya.
              </p>
            ) : (
              <ul className="space-y-5">
                {budgetStatuses.map(({ budget, spent, remaining, percentage, status }) => (
                  <li key={budget.id} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate font-semibold text-ink">{budget.category}</span>
                      <span className={`shrink-0 font-semibold tabular-nums ${TONE_TEXT[status]}`}>
                        {remaining >= 0
                          ? `Sisa ${formatRupiah(remaining, true)}`
                          : `Lewat ${formatRupiah(Math.abs(remaining), true)}`}
                      </span>
                    </div>
                    <ProgressBar
                      value={percentage}
                      tone={status}
                      label={`Anggaran ${budget.category} terpakai`}
                    />
                    <p className="text-xs text-ink-3 tabular-nums">
                      {formatRupiah(spent)} dari {formatRupiah(budget.limitAmount)} ({percentage}%)
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <Card className="flex flex-col lg:col-span-7">
          <SectionHeading title={<>Arus kas bulanan<Emoji>📊</Emoji></>} className="mb-4" />
          <div className="h-[300px] lg:h-auto lg:min-h-[300px] lg:flex-1">
            <CashflowChart data={monthlyTrend} />
          </div>
        </Card>

        <Card className="flex flex-col lg:col-span-5">
          <SectionHeading
            title={<>Paling banyak keluar di<Emoji>📍</Emoji></>}
            className="mb-4"
            action={
              <button type="button" onClick={() => onNavigate('heatmap')} className={linkButton}>
                Lihat peta
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            }
          />
          {districts.length === 0 ? (
            <p className="flex flex-1 items-center justify-center py-8 text-center text-sm text-ink-3">
              Isi wilayah saat mencatat pengeluaran untuk melihat area terpadat.
            </p>
          ) : (
            <ol className="grid flex-1 grid-cols-2 gap-2">
              {districts.map((d, i) => (
                <li
                  key={d.district}
                  className={`flex flex-col justify-between rounded-xl border-2 border-edge/50 p-3.5 ${heatClass(d.intensity)} ${
                    i === 0 ? 'col-span-2' : ''
                  } ${i === districts.length - 1 && districts.length % 2 === 0 ? 'col-span-2' : ''}`}
                >
                  <span className="truncate text-sm font-medium">{d.district}</span>
                  <span className="mt-1 flex items-baseline justify-between gap-2">
                    <span className={`font-bold tabular-nums ${i === 0 ? 'text-2xl' : 'text-base'}`}>
                      {formatRupiah(d.amount, true)}
                    </span>
                    <span className="text-xs tabular-nums">{d.count}x bayar</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}
