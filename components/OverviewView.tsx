'use client';

import React, { useMemo } from 'react';
import { ChevronRight, Plus, ScanLine } from 'lucide-react';
import {
  computeBudgetOverview,
  computeCategoryBreakdown,
  computeMonthlyTrend,
  computeRegionHeatmap,
  computeSummary,
  formatDateId,
  formatRupiah,
  getCurrentMonthKey,
  getTodayDateStr,
  PERIOD_TEXT,
  untilToday,
} from '@/lib/finance-utils';
import { accountBalances, overdraftOf, savedAmount } from '@/lib/accounts';
import { readCondition } from '@/lib/condition';
import type { AppTab, BudgetItem, PeriodFilter, TransactionItem, TransferItem, WealthData } from '@/lib/types';
import { CashflowChart } from './CashflowChart';
import { CategoryDonut } from './CategoryDonut';
import { Ikon, TitleIkon, type IkonName } from './Ikon';
import { InsightCard } from './InsightCard';
import { Mascot } from './Mascot';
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
import { useStore } from './StoreProvider';

interface OverviewViewProps {
  /** Catatan pada periode yang dipilih */
  transactions: TransactionItem[];
  allTransactions: TransactionItem[];
  /** Transfer pada periode yang dipilih, termasuk setoran kantong tabungan */
  transfers: TransferItem[];
  period: PeriodFilter;
  budgets: BudgetItem[];
  wealth: WealthData;
  onNavigate: (tab: AppTab) => void;
  onManagePockets: () => void;
  /** Membuka daftar transaksi yang memuat catatan bertanggal nanti */
  onShowUpcoming: () => void;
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

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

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
  transfers,
  period,
  budgets,
  wealth,
  onNavigate,
  onManagePockets,
  onShowUpcoming,
  onAddNew,
  onOpen,
  onEdit,
  onDelete,
  onImportDemo,
  isEmpty,
  deviceCount,
  onCopyDevice,
}: OverviewViewProps) {
  const today = getTodayDateStr();
  const past = useMemo(() => untilToday(allTransactions, today), [allTransactions, today]);
  const upcoming = allTransactions.length - past.length;
  const { categories: book, goals } = useStore();
  const summary = useMemo(() => computeSummary(transactions), [transactions]);
  const categories = useMemo(
    () => computeCategoryBreakdown(transactions),
    [transactions]
  );
  const monthlyTrend = useMemo(
    () => computeMonthlyTrend(past).slice(-6),
    [past]
  );
  const regions = useMemo(() => computeRegionHeatmap(transactions).slice(0, 6), [transactions]);
  const { statuses, unbudgeted } = useMemo(
    () => computeBudgetOverview(budgets, past, getCurrentMonthKey()),
    [budgets, past]
  );
  const budgetStatuses = statuses.slice(0, 4);
  const outside = unbudgeted.reduce((sum, u) => sum + u.spent, 0);
  const balances = useMemo(
    () => accountBalances(wealth, past, today),
    [wealth, past, today]
  );
  const condition = useMemo(
    () => readCondition({ transactions: past, budgets, wealth }, today),
    [past, budgets, wealth, today]
  );
  const totalBalance = [...balances.values()].reduce((sum, v) => sum + v, 0);
  const inPockets = savedAmount(untilToday(wealth.transfers, today));
  const saved = savedAmount(transfers);
  /** Isi kantong dari sebelum setoran diambil dari akun; tidak bertanggal, jadi tidak bisa ikut periode */
  const unsourced = goals.reduce((sum, g) => sum + g.currentAmount, 0);
  const overdrawn = wealth.accounts.filter((a) => balances.get(a.id)! < 0);
  // Tiga kotak: akun utama lalu yang saldonya terbesar
  const [mainAccount, ...others] = wealth.accounts;
  const sortedAccounts = [mainAccount, ...others.sort((a, b) => balances.get(b.id)! - balances.get(a.id)!)];
  const shownAccounts = sortedAccounts.slice(0, 3);
  const hiddenAccounts = sortedAccounts.slice(3);
  const recentTx = useMemo(() => transactions.slice(0, 8), [transactions]);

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

  const range = PERIOD_TEXT[period];
  const savedShare = Math.round((saved / summary.totalIncome) * 100);
  const savingsNote =
    saved === 0
      ? 'Belum ada setoran'
      : saved < 0
        ? 'Lebih banyak diambil'
        : summary.totalIncome === 0
          ? 'di kantong tabungan'
          : `${savedShare || '<1'}% dari uang masuk`;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <Card className="flex items-center gap-4 py-4 sm:gap-6 sm:py-5">
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-medium text-ink-2 sm:text-xl">Total saldo saat ini</h2>
              <FitText
                max={48}
                className={`font-display leading-tight font-semibold ${totalBalance < 0 ? 'text-out' : 'text-ink'}`}
              >
                {formatRupiah(totalBalance)}
              </FitText>
              <p className="mt-0.5 text-sm text-ink-2 sm:text-base">
                Di {wealth.accounts.length} akun, sampai {formatDateId(today)}
              </p>
              {inPockets > 0 && (
                <p className="text-sm text-ink-2 tabular-nums sm:text-base">
                  {formatRupiah(inPockets)} lagi di{' '}
                  <button type="button" onClick={onManagePockets} className={`${linkButton} sm:text-base`}>
                    kantong tabungan
                  </button>
                </p>
              )}
              {upcoming > 0 && (
                <p className="mt-1 text-sm text-ink-3">
                  {upcoming} catatan bertanggal nanti belum dihitung.{' '}
                  <button type="button" onClick={onShowUpcoming} className={linkButton}>
                    Lihat
                  </button>
                </p>
              )}
            </div>
            <Ikon name="dompet" className="h-16 w-16 shrink-0 sm:h-24 sm:w-24" />
          </Card>

          <InsightCard condition={condition} onNavigate={onNavigate} />

          <section aria-labelledby="arus-uang">
          <h2 id="arus-uang" className="mb-3 text-xl font-semibold text-ink">
            Uang masuk dan keluar <span className="text-base font-medium text-ink-3">{range}</span>
          </h2>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:gap-5">
            <TintCard
              label="Masuk"
              value={formatRupiah(summary.totalIncome)}
              note={`dari ${summary.transactionCount - summary.expenseCount} transaksi`}
              icon="gaji"
              className="border-sage-edge bg-sage"
            />
            <TintCard
              label="Keluar"
              value={formatRupiah(summary.totalExpense)}
              note={`dari ${summary.expenseCount} transaksi`}
              icon="tas"
              className="border-terra-edge bg-terra"
            />
            <TintCard
              label="Ditabung"
              value={formatRupiah(saved)}
              note={savingsNote}
              icon="celeng"
              className="border-cta-edge bg-cta"
            />
          </dl>
          {summary.transactionCount > 0 && (
            <p className="mt-3 text-sm text-ink-2 tabular-nums sm:text-[15px]">
              {summary.netBalance >= 0 ? 'Masuk dikurangi keluar, tersisa ' : 'Uang keluar melebihi uang masuk '}
              <strong className="font-bold text-ink">{formatRupiah(Math.abs(summary.netBalance))}</strong>.
            </p>
          )}
          {unsourced > 0 && (
            <p className="mt-3 rounded-xl bg-warn-soft px-3.5 py-2.5 text-sm text-warn tabular-nums">
              {formatRupiah(unsourced)} di kantong tabungan belum dihitung di sini karena akun asalnya belum dicatat.{' '}
              <button type="button" onClick={onManagePockets} className={linkButton}>
                Pilih akunnya
              </button>
            </p>
          )}
          </section>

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
            {hiddenAccounts.length > 0 && (
              <p className="mt-3 text-sm text-ink-2 tabular-nums">
                {hiddenAccounts.length} akun lain berjumlah{' '}
                {formatRupiah(hiddenAccounts.reduce((sum, a) => sum + balances.get(a.id)!, 0))}.
              </p>
            )}
          </Card>

          <Card className="flex flex-1 flex-col overflow-hidden p-0 sm:p-0">
            <SectionHeading
              title={<>Transaksi terbaru<TitleIkon name="catat" /></>}
              description={capital(range)}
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
              <ul className="grid flex-1 auto-rows-fr grid-cols-1 divide-y divide-line border-t border-line max-lg:[&>li:nth-child(n+6)]:hidden">
                {recentTx.map((tx) => (
                  <TransactionRow key={tx.id} tx={tx} onOpen={onOpen} onEdit={onEdit} onDelete={onDelete} />
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <SectionHeading
              title={
                <>
                  Ke mana uang pergi
                  <TitleIkon name="donat" />
                </>
              }
              description={categories.length > 0 ? `${formatRupiah(summary.totalExpense)}, ${range}` : capital(range)}
              className="mb-4"
            />
            {categories.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-3">
                Belum ada pengeluaran pada periode ini.
              </p>
            ) : (
              <CategoryDonut data={categories} />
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
                      <span className="truncate font-semibold text-ink">{book.name(budget.category)}</span>
                      <span className={`shrink-0 font-semibold tabular-nums ${TONE_TEXT[status]}`}>
                        {remaining >= 0
                          ? `Sisa ${formatRupiah(remaining, true)}`
                          : `Lewat ${formatRupiah(Math.abs(remaining), true)}`}
                      </span>
                    </div>
                    <ProgressBar
                      value={percentage}
                      tone={status}
                      label={`Anggaran ${book.name(budget.category)} terpakai`}
                    />
                    <p className="text-xs text-ink-3 tabular-nums">
                      {formatRupiah(spent)} dari {formatRupiah(budget.limitAmount)} ({percentage}%)
                    </p>
                  </li>
                ))}
              </ul>
              {outside > 0 && (
                <p className="mt-5 rounded-xl bg-sunken px-3.5 py-2.5 text-sm text-ink-2 tabular-nums">
                  {formatRupiah(outside)} lagi keluar di kategori tanpa batas: {unbudgeted.map((u) => book.name(u.category)).join(', ')}.
                </p>
              )}
              </>
            )}
          </Card>

          <Card className="flex flex-1 flex-col">
            <SectionHeading
              title={<>Paling banyak keluar di<TitleIkon name="pin" /></>}
              description={capital(range)}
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
                    <span className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className={`font-bold whitespace-nowrap tabular-nums ${i === 0 ? 'text-2xl' : 'text-base'}`}>
                        {formatRupiah(d.amount, true)}
                      </span>
                      <span className="text-xs whitespace-nowrap tabular-nums">{d.count}x bayar</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>

      <Card>
        <SectionHeading
          title={<>Arus kas bulanan<TitleIkon name="grafik" /></>}
          description="Enam bulan terakhir yang ada catatannya"
          className="mb-4"
        />
        <div className="h-[300px]">
          <CashflowChart data={monthlyTrend} />
        </div>
      </Card>
    </div>
  );
}
