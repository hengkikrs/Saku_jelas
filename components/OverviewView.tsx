'use client';

import React, { useMemo } from 'react';
import { ChevronRight, Plus, ScanLine } from 'lucide-react';
import {
  computeBudgetOverview,
  computeCategoryBreakdown,
  computeMonthlyTrend,
  computeRegionHeatmap,
  computeSummary,
  formatRupiah,
  getCurrentMonthKey,
  getTodayDateStr,
} from '@/lib/finance-utils';
import { accountBalances, overdraftOf } from '@/lib/accounts';
import type { AppTab, BudgetItem, TransactionItem, WealthData } from '@/lib/types';
import { CashflowChart } from './CashflowChart';
import { CategoryDonut } from './CategoryDonut';
import { Ikon, TitleIkon, type IkonName } from './Ikon';
import { Mascot, type MascotPose } from './Mascot';
import { TransactionRow } from './TransactionRow';
import {
  AccountIcon,
  Card,
  FitText,
  ProgressBar,
  SectionHeading,
  TONE_TEXT,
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
  wealth: WealthData;
  onNavigate: (tab: AppTab) => void;
  onAddNew: () => void;
  onOpen: (tx: TransactionItem) => void;
  onEdit: (tx: TransactionItem) => void;
  onDelete: (id: string) => void;
  onImportDemo: () => void;
  /** Belum ada catatan sama sekali, di periode mana pun */
  isEmpty: boolean;
  /** Catatan di perangkat yang belum ada di akun Google */
  deviceCount: number;
  onCopyDevice: () => void;
}

/** Kartu angka berwarna: teksnya selalu gelap agar kontras di kedua mode. */
function TintCard({
  label,
  value,
  note,
  icon,
  className,
  children,
}: {
  label: string;
  value: string;
  note: string;
  icon: IkonName;
  className: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={`min-w-0 rounded-2xl border-2 p-4 text-on-tint shadow-card sm:px-5 ${className}`}>
      <div className="flex items-start justify-between gap-2">
        <dt className="font-display text-[17px]">{label}</dt>
        <Ikon name={icon} className="-mt-1.5 -mr-1.5 h-13 w-13" />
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
  wealth,
  onNavigate,
  onAddNew,
  onOpen,
  onEdit,
  onDelete,
  onImportDemo,
  isEmpty,
  deviceCount,
  onCopyDevice,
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
  const regions = useMemo(() => computeRegionHeatmap(transactions).slice(0, 6), [transactions]);
  const { statuses, unbudgeted } = useMemo(
    () => computeBudgetOverview(budgets, allTransactions, getCurrentMonthKey()),
    [budgets, allTransactions]
  );
  const budgetStatuses = statuses.slice(0, 4);
  const outside = unbudgeted.reduce((sum, u) => sum + u.spent, 0);
  const balances = useMemo(
    () => accountBalances(wealth, allTransactions, getTodayDateStr()),
    [wealth, allTransactions]
  );
  const totalBalance = [...balances.values()].reduce((sum, v) => sum + v, 0);
  const overdrawn = wealth.accounts.filter((a) => balances.get(a.id)! < 0);
  // Tiga kotak: akun utama lalu yang saldonya terbesar
  const [mainAccount, ...others] = wealth.accounts;
  const shownAccounts = [mainAccount, ...others.sort((a, b) => balances.get(b.id)! - balances.get(a.id)!)].slice(0, 3);
  const recentTx = useMemo(() => transactions.slice(0, 5), [transactions]);

  if (isEmpty) {
    return (
      <Card className="mx-auto mt-6 max-w-2xl space-y-6 text-center sm:p-12">
        <Mascot pose="nabung" className="mx-auto h-48" />
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-balance text-ink">Saku Anda masih kosong</h2>
          <p className="mx-auto max-w-lg leading-relaxed text-ink-2">
            Catat transaksi pertama, pindai foto struk belanja, atau muat contoh transaksi untuk
            melihat cara kerja petanya.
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
          <button type="button" onClick={onImportDemo} className={btnQuiet}>
            Muat data contoh
          </button>
        </div>
        {deviceCount > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-3 rounded-xl bg-sunken p-4">
            <p className="text-[15px] text-ink-2">
              Ada {deviceCount} catatan di perangkat ini dari sebelum Anda masuk.
            </p>
            <button type="button" onClick={onCopyDevice} className={btnSecondary}>
              Salin ke akun saya
            </button>
          </div>
        )}
      </Card>
    );
  }

  // Pada rentang sehari atau seminggu, belum ada pemasukan itu wajar, bukan tanda bokek
  const noIncome = summary.totalIncome === 0;
  const savingsNote = noIncome
    ? 'Belum ada uang masuk'
    : summary.savingsRate >= 20
      ? 'Di atas target 20%'
      : summary.savingsRate >= 0
        ? 'Di bawah target 20%'
        : 'Belum ada sisa';
  const [pose, mood]: [MascotPose, string] =
    transactions.length === 0
      ? ['santai', 'Belum ada catatan pada periode ini.']
      : noIncome
        ? ['mikir', 'Belum ada uang masuk pada periode ini.']
        : summary.netBalance < 0
          ? ['bokek', 'Pengeluaran melebihi pemasukan. Cek kategori terbesarnya.']
          : summary.savingsRate >= 20
            ? ['santai', 'Santai, pengeluaran masih terkendali.']
            : ['mikir', 'Masih aman, tapi sisanya tipis.'];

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
              icon="dompet"
              className="border-sage-edge bg-sage"
            />
            <TintCard
              label="Keluar"
              value={formatRupiah(summary.totalExpense)}
              note={`${formatRupiah(summary.avgDailyExpense, true)} per hari aktif`}
              icon="tas"
              className="border-terra-edge bg-terra"
            />
            <TintCard
              label="Ditabung"
              value={`${summary.savingsRate}%`}
              note={savingsNote}
              icon="celeng"
              className="border-cta-edge bg-cta"
            />
          </dl>

          <Card className="p-4 sm:p-5">
            <SectionHeading
              title={<>Akun saya<TitleIkon name="kartu" /></>}
              description={`Total ${formatRupiah(totalBalance)} di ${wealth.accounts.length} akun`}
              action={
                <button type="button" onClick={() => onNavigate('accounts')} className={linkButton}>
                  Kelola
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              }
            />
            {overdrawn.length > 0 && (
              <p className="mt-3 rounded-xl bg-out-soft px-3.5 py-2.5 text-sm text-out">
                Saldo {overdrawn.map((a) => a.name).join(', ')} minus {formatRupiah(overdraftOf(balances))}, jadi dihitung
                sebagai utang.{' '}
                <button type="button" onClick={() => onNavigate('accounts')} className={linkButton}>
                  Lihat akun
                </button>
              </p>
            )}
            <ul className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {shownAccounts.map((a) => {
                const balance = balances.get(a.id) ?? 0;
                return (
                  <li key={a.id} className="flex min-w-0 items-center gap-2.5 rounded-xl border-2 border-line-strong bg-sunken/60 p-2.5">
                    <AccountIcon kind={a.kind} className="h-10 w-10" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-ink-2">{a.name}</span>
                      <FitText max={17} className={`font-bold tabular-nums ${balance < 0 ? 'text-out' : 'text-ink'}`}>
                        {formatRupiah(balance)}
                      </FitText>
                    </span>
                  </li>
                );
              })}
              {shownAccounts.length < 3 && (
                <li className="flex min-w-0">
                  <button
                    type="button"
                    onClick={() => onNavigate('accounts')}
                    className="flex min-h-15 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-line-strong px-2 text-sm font-bold text-ink-2 hover:bg-sunken"
                  >
                    <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Tambah akun
                  </button>
                </li>
              )}
            </ul>
          </Card>

          <Card className="flex flex-1 flex-col overflow-hidden p-0 sm:p-0">
            <SectionHeading
              title={<>Transaksi terbaru<TitleIkon name="catat" /></>}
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
                  <TransactionRow key={tx.id} tx={tx} onOpen={onOpen} onEdit={onEdit} onDelete={onDelete} />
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
                  <TitleIkon name="donat" />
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
              title={<>Anggaran bulan ini<TitleIkon name="target" /></>}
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
              <>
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
              {outside > 0 && (
                <p className="mt-5 rounded-xl bg-sunken px-3.5 py-2.5 text-sm text-ink-2 tabular-nums">
                  {formatRupiah(outside)} lagi keluar di kategori tanpa batas: {unbudgeted.map((u) => u.category).join(', ')}.
                </p>
              )}
              </>
            )}
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <Card className="flex flex-col lg:col-span-7">
          <SectionHeading title={<>Arus kas bulanan<TitleIkon name="grafik" /></>} className="mb-4" />
          <div className="h-[300px] lg:h-auto lg:min-h-[300px] lg:flex-1">
            <CashflowChart data={monthlyTrend} />
          </div>
        </Card>

        <Card className="flex flex-col lg:col-span-5">
          <SectionHeading
            title={<>Paling banyak keluar di<TitleIkon name="pin" /></>}
            className="mb-4"
            action={
              <button type="button" onClick={() => onNavigate('heatmap')} className={linkButton}>
                Lihat peta
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            }
          />
          {regions.length === 0 ? (
            <p className="flex flex-1 items-center justify-center py-8 text-center text-sm text-ink-3">
              Isi wilayah saat mencatat pengeluaran untuk melihat area terpadat.
            </p>
          ) : (
            <ol className="grid flex-1 grid-cols-2 gap-2">
              {regions.map((d, i) => (
                <li
                  key={d.region}
                  className={`flex flex-col justify-between rounded-xl border-2 border-edge/50 p-3.5 ${heatClass(d.intensity)} ${
                    i === 0 ? 'col-span-2' : ''
                  } ${i === regions.length - 1 && regions.length % 2 === 0 ? 'col-span-2' : ''}`}
                >
                  <span className="truncate text-sm font-medium">{d.region}</span>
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
