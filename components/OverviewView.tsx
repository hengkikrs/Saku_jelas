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
import {
  Card,
  PocketMark,
  ProgressBar,
  SectionHeading,
  TONE_TEXT,
  TransactionRow,
  btnPrimary,
  btnQuiet,
  btnSecondary,
  categoryColor,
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

const NOTE_HEIGHTS = ['h-28', 'h-27', 'h-26', 'h-25', 'h-24'];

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
  const topCategories = useMemo(
    () => computeCategoryBreakdown(transactions).slice(0, 5),
    [transactions]
  );
  const monthlyTrend = useMemo(
    () => computeMonthlyTrend(allTransactions).slice(-6),
    [allTransactions]
  );
  const districts = useMemo(
    () => computeDistrictHeatmap(transactions).filter((d) => d.amount > 0).slice(0, 6),
    [transactions]
  );
  const budgetStatuses = useMemo(
    () => computeBudgetStatuses(budgets, allTransactions, getCurrentMonthKey()).slice(0, 4),
    [budgets, allTransactions]
  );
  const recentTx = useMemo(() => transactions.slice(0, 6), [transactions]);

  if (isCloudEmpty) {
    return (
      <Card className="mx-auto mt-6 max-w-2xl space-y-6 text-center sm:p-12">
        <PocketMark className="mx-auto h-16 w-16" />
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
      ? 'Sehat, di atas target 20%'
      : summary.savingsRate >= 0
        ? 'Di bawah target 20%'
        : 'Pengeluaran melebihi pemasukan';

  return (
    <div className="space-y-6">
      {/* Saku: saldo di kantong, lembar uang menunjukkan ke mana uang pergi */}
      <section aria-label="Isi saku" className="overflow-hidden">
        {topCategories.length > 0 && (
          <ul
            aria-label="Pengeluaran terbesar per kategori"
            className="-mb-3 flex items-end gap-1.5 px-5 sm:gap-2 sm:px-10"
          >
            {topCategories.map((cat, i) => (
              <li
                key={cat.category}
                // Lebar mengikuti porsi pengeluaran, dengan batas minimum agar teks terbaca
                style={{
                  flexGrow: Math.max(cat.percentage, 14),
                  animationDelay: `${i * 60}ms`,
                  backgroundColor: categoryColor(cat.category),
                }}
                className={`banknote min-w-25 basis-0 px-3 pt-3 sm:px-4 ${NOTE_HEIGHTS[i]} ${
                  i > 2 ? 'hidden md:block' : ''
                }`}
              >
                <p className="truncate text-xs font-medium">{cat.category}</p>
                <p className="truncate text-base font-extrabold tabular-nums sm:text-lg">
                  {formatRupiah(cat.amount, true)}
                </p>
                <p className="truncate text-xs tabular-nums">{cat.percentage}%</p>
              </li>
            ))}
          </ul>
        )}

        <div className="pocket bg-pocket px-7 pt-8 pb-9 text-white sm:px-10 sm:pt-9 sm:pb-10">
          <div className="grid gap-7 lg:grid-cols-[1.25fr_2fr] lg:items-end lg:gap-10">
            <div>
              <h2 className="text-sm font-medium tracking-normal text-white/85">Isi saku periode ini</h2>
              <p className="mt-1 text-[2rem] leading-tight font-extrabold tracking-tight tabular-nums sm:text-[2.75rem]">
                {formatRupiah(summary.netBalance)}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
              <div>
                <dt className="text-sm text-white/85">Masuk</dt>
                <dd className="mt-0.5 text-lg font-bold tabular-nums sm:text-xl">
                  {formatRupiah(summary.totalIncome)}
                </dd>
                <dd className="mt-0.5 text-xs text-white/85">
                  dari {summary.transactionCount - summary.expenseCount} transaksi
                </dd>
              </div>
              <div>
                <dt className="text-sm text-white/85">Keluar</dt>
                <dd className="mt-0.5 text-lg font-bold tabular-nums sm:text-xl">
                  {formatRupiah(summary.totalExpense)}
                </dd>
                <dd className="mt-0.5 text-xs text-white/85">
                  {formatRupiah(summary.avgDailyExpense, true)} per hari aktif
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <dt className="text-sm text-white/85">Ditabung</dt>
                <dd className="mt-0.5 text-lg font-bold tabular-nums sm:text-xl">
                  {summary.savingsRate}%
                </dd>
                <dd className="mt-0.5 text-xs text-white/85">{savingsNote}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <Card className="flex flex-col lg:col-span-7">
          <SectionHeading title="Arus kas bulanan" className="mb-4" />
          <div className="h-[300px] lg:h-auto lg:min-h-[300px] lg:flex-1">
            <CashflowChart data={monthlyTrend} />
          </div>
        </Card>

        <Card className="flex flex-col lg:col-span-5">
          <SectionHeading
            title="Paling banyak keluar di"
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
                  className={`flex flex-col justify-between rounded-xl p-3.5 ${heatClass(d.intensity)} ${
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

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <SectionHeading
            title="Anggaran bulan ini"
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

        <Card className="overflow-hidden p-0 sm:p-0 lg:col-span-7">
          <SectionHeading
            title="Transaksi terbaru"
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
            <ul className="divide-y divide-line border-t border-line">
              {recentTx.map((tx) => (
                <TransactionRow key={tx.id} tx={tx} onEdit={onEdit} onDelete={onDelete} />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
