'use client';

import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  computeBudgetStatuses,
  formatDateId,
  formatRupiah,
  getCurrentMonthKey,
} from '@/lib/finance-utils';
import {
  EXPENSE_CATEGORIES,
  type BudgetItem,
  type ExpenseCategory,
  type GoalColor,
  type GoalItem,
  type TransactionItem,
} from '@/lib/types';

interface BudgetsViewProps {
  budgets: BudgetItem[];
  goals: GoalItem[];
  transactions: TransactionItem[];
  onUpsertBudget: (category: ExpenseCategory, limitAmount: number, month?: string) => Promise<void>;
  onDeleteBudget: (id: string) => Promise<void>;
  onAddGoal: (input: {
    name: string;
    targetAmount: number;
    currentAmount: number;
    deadline: string;
    color: GoalColor;
  }) => Promise<void>;
  onUpdateGoalAmount: (id: string, currentAmount: number) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
}

const GOAL_BAR_COLOR: Record<GoalColor, string> = {
  teal: 'bg-[#0F766E]',
  sky: 'bg-sky-600',
  amber: 'bg-amber-500',
  rose: 'bg-rose-600',
  slate: 'bg-slate-600',
};

export function BudgetsView({
  budgets,
  goals,
  transactions,
  onUpsertBudget,
  onDeleteBudget,
  onAddGoal,
  onUpdateGoalAmount,
  onDeleteGoal,
}: BudgetsViewProps) {
  const monthKey = getCurrentMonthKey();
  const statuses = useMemo(
    () => computeBudgetStatuses(budgets, transactions, monthKey),
    [budgets, transactions, monthKey]
  );

  const totalLimit = statuses.reduce((s, x) => s + x.budget.limitAmount, 0);
  const totalSpent = statuses.reduce((s, x) => s + x.spent, 0);
  const totalRemaining = totalLimit - totalSpent;

  // Budget form state
  const [showBudgetForm, setShowBudgetForm] = useState(false);
  const [bCat, setBCat] = useState<ExpenseCategory>('Makanan & Minuman');
  const [bLimit, setBLimit] = useState('1500000');
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [editBudgetVal, setEditBudgetVal] = useState('');

  // Goal form state
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [gName, setGName] = useState('');
  const [gTarget, setGTarget] = useState('');
  const [gCurrent, setGCurrent] = useState('');
  const [gDeadline, setGDeadline] = useState('');
  const [gColor, setGColor] = useState<GoalColor>('teal');
  const [depositId, setDepositId] = useState<string | null>(null);
  const [depositVal, setDepositVal] = useState('');

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(bLimit.replace(/[^\d]/g, ''));
    if (!Number.isFinite(val) || val <= 0) return;
    await onUpsertBudget(bCat, val, monthKey);
    setShowBudgetForm(false);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(gTarget.replace(/[^\d]/g, ''));
    const current = Number(gCurrent.replace(/[^\d]/g, '') || 0);
    if (!gName.trim() || !Number.isFinite(target) || target <= 0) return;
    await onAddGoal({
      name: gName.trim(),
      targetAmount: target,
      currentAmount: current,
      deadline: gDeadline,
      color: gColor,
    });
    setGName('');
    setGTarget('');
    setGCurrent('');
    setGDeadline('');
    setShowGoalForm(false);
  };

  return (
    <div className="space-y-6">
      {/* Monthly budget summary */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Batas Anggaran
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatRupiah(totalLimit)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {statuses.length} kategori terpantau bulan ini
          </p>
        </div>

        <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Sudah Terpakai
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-rose-700 dark:text-rose-400 mt-1">
            {formatRupiah(totalSpent)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0}% dari total anggaran
          </p>
        </div>

        <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Sisa Anggaran Aman
          </p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
              totalRemaining >= 0
                ? 'text-teal-700 dark:text-teal-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {formatRupiah(totalRemaining)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {totalRemaining >= 0 ? 'Masih sesuai rencana' : 'Perlu penghematan'}
          </p>
        </div>
      </section>

      {/* Budgets List */}
      <section className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
              Batas Pengeluaran per Kategori
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Peringatan muncul otomatis saat pemakaian mencapai 80% atau melebihi batas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowBudgetForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-medium transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Atur Anggaran
          </button>
        </div>

        {showBudgetForm && (
          <form
            onSubmit={handleSaveBudget}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label
                htmlFor="budget-cat"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Kategori
              </label>
              <select
                id="budget-cat"
                value={bCat}
                onChange={(e) => setBCat(e.target.value as ExpenseCategory)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="budget-limit"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Batas per Bulan (Rp)
              </label>
              <input
                id="budget-limit"
                type="text"
                inputMode="numeric"
                value={bLimit}
                onChange={(e) => setBLimit(e.target.value.replace(/[^\d]/g, ''))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm font-mono tabular-nums"
                required
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-medium"
              >
                Simpan
              </button>
              <button
                type="button"
                onClick={() => setShowBudgetForm(false)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300"
              >
                Batal
              </button>
            </div>
          </form>
        )}

        {statuses.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            Belum ada anggaran bulanan. Klik &ldquo;Atur Anggaran&rdquo; untuk memulai.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {statuses.map(({ budget, spent, remaining, percentage, status }) => {
              const barColor =
                status === 'exceeded'
                  ? 'bg-rose-600'
                  : status === 'warning'
                  ? 'bg-amber-500'
                  : 'bg-[#0F766E]';
              const label =
                status === 'exceeded'
                  ? 'Melebihi Batas'
                  : status === 'warning'
                  ? 'Hampir Penuh'
                  : 'Aman';
              const isEditing = editingBudgetId === budget.id;

              return (
                <div
                  key={budget.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {budget.category}
                      </h3>
                      <p
                        className={`text-xs font-medium mt-0.5 ${
                          status === 'exceeded'
                            ? 'text-rose-700 dark:text-rose-400'
                            : status === 'warning'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-teal-700 dark:text-teal-400'
                        }`}
                      >
                        {percentage}% terpakai · {label}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBudgetId(budget.id);
                          setEditBudgetVal(String(budget.limitAmount));
                        }}
                        aria-label={`Ubah batas ${budget.category}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteBudget(budget.id)}
                        aria-label={`Hapus anggaran ${budget.category}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${Math.min(100, percentage)}%` }}
                    />
                  </div>

                  {isEditing ? (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editBudgetVal}
                        aria-label={`Batas baru untuk ${budget.category}`}
                        onChange={(e) =>
                          setEditBudgetVal(e.target.value.replace(/[^\d]/g, ''))
                        }
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const n = Number(editBudgetVal);
                          if (n > 0) await onUpsertBudget(budget.category, n, budget.month);
                          setEditingBudgetId(null);
                        }}
                        aria-label="Simpan batas baru"
                        className="p-1.5 rounded-lg bg-[#0F766E] text-white"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingBudgetId(null)}
                        aria-label="Batal ubah batas"
                        className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>{formatRupiah(spent)} / {formatRupiah(budget.limitAmount)}</span>
                      <span>
                        {remaining >= 0
                          ? `Sisa ${formatRupiah(remaining, true)}`
                          : `Lebih ${formatRupiah(Math.abs(remaining), true)}`}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Savings Goals / Kantong Tabungan */}
      <section className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
              Kantong Tabungan
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pantau kemajuan tujuan keuangan jangka pendek maupun jangka panjang Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowGoalForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-medium transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Kantong
          </button>
        </div>

        {showGoalForm && (
          <form
            onSubmit={handleSaveGoal}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label htmlFor="goal-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Nama Tujuan
              </label>
              <input
                id="goal-name"
                type="text"
                value={gName}
                onChange={(e) => setGName(e.target.value)}
                placeholder="Misal: Dana Pendidikan"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm"
                required
              />
            </div>
            <div>
              <label htmlFor="goal-target" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Target (Rp)
              </label>
              <input
                id="goal-target"
                type="text"
                inputMode="numeric"
                value={gTarget}
                onChange={(e) => setGTarget(e.target.value.replace(/[^\d]/g, ''))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm font-mono tabular-nums"
                required
              />
            </div>
            <div>
              <label htmlFor="goal-current" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Saldo Awal (Rp)
              </label>
              <input
                id="goal-current"
                type="text"
                inputMode="numeric"
                value={gCurrent}
                onChange={(e) => setGCurrent(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="0"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="goal-deadline" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Target Tanggal
              </label>
              <input
                id="goal-deadline"
                type="date"
                value={gDeadline}
                onChange={(e) => setGDeadline(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm font-mono"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={gColor}
                aria-label="Warna kantong tabungan"
                onChange={(e) => setGColor(e.target.value as GoalColor)}
                className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs"
              >
                <option value="teal">Toska</option>
                <option value="sky">Biru</option>
                <option value="amber">Kuning</option>
                <option value="rose">Merah</option>
                <option value="slate">Abu</option>
              </select>
              <button
                type="submit"
                className="flex-1 px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-medium"
              >
                Simpan
              </button>
            </div>
          </form>
        )}

        {goals.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            Belum ada kantong tabungan. Buat satu untuk mulai menabung dengan terarah.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {goals.map((goal) => {
              const pct =
                goal.targetAmount > 0
                  ? Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100))
                  : 0;
              return (
                <div
                  key={goal.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {goal.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {goal.deadline ? `Target ${formatDateId(goal.deadline)}` : 'Tanpa tenggat'}
                          <span aria-hidden="true"> · </span>
                          {pct}%
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteGoal(goal.id)}
                        aria-label={`Hapus kantong ${goal.name}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${GOAL_BAR_COLOR[goal.color] ?? 'bg-[#0F766E]'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatRupiah(goal.currentAmount)} / {formatRupiah(goal.targetAmount)}
                    </p>
                  </div>

                  {depositId === goal.id ? (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={depositVal}
                        placeholder="Nominal +"
                        aria-label={`Tambah saldo untuk ${goal.name}`}
                        onChange={(e) => setDepositVal(e.target.value.replace(/[^\d]/g, ''))}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const add = Number(depositVal);
                          if (add > 0) await onUpdateGoalAmount(goal.id, goal.currentAmount + add);
                          setDepositId(null);
                          setDepositVal('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#0F766E] text-white text-xs font-medium"
                      >
                        Tambah
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDepositId(null);
                          setDepositVal('');
                        }}
                        aria-label="Batal tambah saldo"
                        className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDepositId(goal.id);
                        setDepositVal('');
                      }}
                      className="text-xs font-medium text-[#0F766E] dark:text-teal-400 hover:underline self-start"
                    >
                      + Tambah Tabungan
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
