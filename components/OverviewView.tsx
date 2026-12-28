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
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  MapPin,
  Pencil,
  Plus,
  ScanLine,
  Trash2,
} from 'lucide-react';
import {
  computeBudgetStatuses,
  computeDistrictHeatmap,
  computeMonthlyTrend,
  computeSummary,
  formatDateId,
  formatRupiah,
  getCurrentMonthKey,
} from '@/lib/finance-utils';
import type { AppTab, BudgetItem, TransactionItem } from '@/lib/types';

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

function heatBgClass(intensity: number): string {
  if (intensity >= 0.75) return 'bg-[#0F766E] text-white';
  if (intensity >= 0.45) return 'bg-[#14B8A6] text-white';
  if (intensity >= 0.2) return 'bg-teal-200 dark:bg-teal-900/70 text-teal-950 dark:text-teal-100';
  if (intensity > 0) return 'bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200';
  return 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400';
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
  const monthlyTrend = useMemo(
    () => computeMonthlyTrend(allTransactions).slice(-6),
    [allTransactions]
  );
  const districts = useMemo(
    () => computeDistrictHeatmap(transactions).filter((d) => d.amount > 0).slice(0, 6),
    [transactions]
  );
  const budgetStatuses = useMemo(
    () =>
      computeBudgetStatuses(budgets, allTransactions, getCurrentMonthKey()).slice(
        0,
        4
      ),
    [budgets, allTransactions]
  );
  const recentTx = useMemo(() => transactions.slice(0, 6), [transactions]);

  if (isCloudEmpty) {
    return (
      <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 sm:p-12 text-center max-w-2xl mx-auto mt-6 space-y-5">
        <div className="space-y-2">
          <h2 className="text-2xl font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100 text-balance">
            Selamat datang di catatan keuangan cloud Anda
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-lg mx-auto">
            Akun cloud Anda masih kosong. Mulai catat transaksi pertama, pindai foto struk belanja, atau muat beberapa contoh transaksi untuk melihat peta pengeluaran bekerja.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onAddNew}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            Catat Transaksi Pertama
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ocr')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
          >
            <ScanLine className="w-4 h-4" />
            Pindai Struk
          </button>
          {onImportDemo && (
            <button
              type="button"
              onClick={onImportDemo}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-[#0F766E] dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors"
            >
              Muat Contoh Data (10 Transaksi)
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 4-column KPI strip */}
      <section
        aria-label="Ringkasan Keuangan Utama"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-3">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Saldo Bersih
          </span>
          <div>
            <p
              className={`text-2xl font-semibold font-mono tabular-nums tracking-tight ${
                summary.netBalance >= 0
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {formatRupiah(summary.netBalance)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {summary.transactionCount} transaksi tercatat
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Pemasukan
            </span>
            <ArrowDownLeft className="w-4 h-4 text-teal-600 dark:text-teal-400" aria-hidden="true" />
          </div>
          <div>
            <p className="text-2xl font-semibold font-mono tabular-nums tracking-tight text-teal-700 dark:text-teal-400">
              {formatRupiah(summary.totalIncome)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Uang masuk pada periode ini
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Pengeluaran
            </span>
            <ArrowUpRight className="w-4 h-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          </div>
          <div>
            <p className="text-2xl font-semibold font-mono tabular-nums tracking-tight text-rose-700 dark:text-rose-400">
              {formatRupiah(summary.totalExpense)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Rata-rata {formatRupiah(summary.avgDailyExpense, true)} / hari aktif
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-3">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Rasio Tabungan
          </span>
          <div>
            <p className="text-2xl font-semibold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
              {summary.savingsRate}%
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {summary.savingsRate >= 20
                ? 'Sehat (di atas target 20%)'
                : summary.savingsRate >= 0
                ? 'Cukup, bisa ditingkatkan'
                : 'Pengeluaran melebihi pemasukan'}
            </p>
          </div>
        </div>
      </section>

      {/* Main row: Cash flow chart + Location Heatmap snapshot */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
                Arus Kas Bulanan
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Perbandingan uang masuk dan keluar setiap bulan
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400 shrink-0">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#0F766E]" />
                Masuk
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#E11D48]" />
                Keluar
              </span>
            </div>
          </div>

          <div className="h-[260px] w-full flex-1">
            {monthlyTrend.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                Belum ada data arus kas untuk ditampilkan.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyTrend} barGap={6}>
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
                    width={54}
                  />
                  <Tooltip
                    formatter={(val, name) => [
                      formatRupiah(Number(val)),
                      name === 'income' ? 'Pemasukan' : 'Pengeluaran',
                    ]}
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      border: 'none',
                      borderRadius: '10px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: '#F8FAFC' }}
                    labelStyle={{ color: '#94A3B8', marginBottom: '4px' }}
                  />
                  <Bar
                    dataKey="income"
                    name="income"
                    fill="#0F766E"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="expense"
                    name="expense"
                    fill="#E11D48"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={36}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Mini Location Heatmap */}
        <div className="lg:col-span-5 bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
                Area Pengeluaran Terpadat
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Wilayah tempat pembayaran paling banyak dilakukan
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('heatmap')}
              className="text-xs font-medium text-[#0F766E] dark:text-teal-400 hover:underline inline-flex items-center gap-0.5 whitespace-nowrap shrink-0"
            >
              Lihat Peta
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {districts.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
              Catat pengeluaran dengan lokasi untuk melihat area terpadat.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 flex-1 content-start">
              {districts.map((d) => (
                <button
                  key={d.district}
                  type="button"
                  onClick={() => onNavigate('heatmap')}
                  className={`p-3.5 rounded-xl text-left transition-transform hover:-translate-y-0.5 ${heatBgClass(
                    d.intensity
                  )}`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs opacity-90">
                    <span className="truncate font-medium">{d.district}</span>
                    <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </div>
                  <p className="text-base font-semibold font-mono tabular-nums mt-2">
                    {formatRupiah(d.amount, true)}
                  </p>
                  <p className="text-[11px] opacity-80 mt-0.5">
                    {d.count} kali bayar
                  </p>
                </button>
              ))}
            </div>
          )}

          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Teratas: {summary.topDistrict?.district ?? '-'}</span>
            <button
              type="button"
              onClick={() => onNavigate('ocr')}
              className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200 hover:text-[#0F766E] dark:hover:text-teal-400 transition-colors"
            >
              <ScanLine className="w-3.5 h-3.5" />
              Pindai Struk Baru
            </button>
          </div>
        </div>
      </section>

      {/* Bottom row: Active Budgets + Recent Transactions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
              Anggaran Bulan Ini
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('budgets')}
              className="text-xs font-medium text-[#0F766E] dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              Kelola
            </button>
          </div>

          {budgetStatuses.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Belum ada batas anggaran bulan ini.
            </p>
          ) : (
            <div className="space-y-4">
              {budgetStatuses.map(({ budget, spent, percentage, status }) => {
                const barColor =
                  status === 'exceeded'
                    ? 'bg-rose-600'
                    : status === 'warning'
                    ? 'bg-amber-500'
                    : 'bg-[#0F766E]';
                const statusLabel =
                  status === 'exceeded'
                    ? 'Melebihi'
                    : status === 'warning'
                    ? 'Hampir Penuh'
                    : 'Aman';
                return (
                  <div key={budget.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {budget.category}
                      </span>
                      <span
                        className={`text-xs font-medium shrink-0 ml-2 ${
                          status === 'exceeded'
                            ? 'text-rose-700 dark:text-rose-400'
                            : status === 'warning'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-teal-700 dark:text-teal-400'
                        }`}
                      >
                        {percentage}% · {statusLabel}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${Math.min(100, percentage)}%` }}
                      />
                    </div>
                    <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {formatRupiah(spent)} / {formatRupiah(budget.limitAmount)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
              Transaksi Terbaru
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-medium text-[#0F766E] dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              Lihat Semua
            </button>
          </div>

          {recentTx.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada transaksi pada periode ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {recentTx.map((tx) => (
                <div
                  key={tx.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {tx.merchant}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {tx.category}
                      <span aria-hidden="true"> · </span>
                      {tx.district}
                      <span aria-hidden="true"> · </span>
                      {formatDateId(tx.date)}
                      {tx.receiptSource === 'ocr' ? ' · Struk OCR' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-sm font-semibold font-mono tabular-nums ${
                        tx.type === 'income'
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatRupiah(tx.amount)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEdit(tx)}
                        aria-label={`Ubah transaksi ${tx.merchant}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(tx.id)}
                        aria-label={`Hapus transaksi ${tx.merchant}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
