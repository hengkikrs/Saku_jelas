'use client';

import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  computeBudgetOverview,
  digitsOnly,
  formatDateId,
  formatRupiah,
  getCurrentMonthKey,
  groupDigits,
  untilToday,
} from '@/lib/finance-utils';
import {
  EXPENSE_CATEGORIES,
  type BudgetItem,
  type ExpenseCategory,
  type GoalColor,
  type GoalItem,
  type TransactionItem,
} from '@/lib/types';
import { TitleIkon } from './Ikon';
import { PiggyBank } from './Mascot';
import { askRemoval } from './Sheet';
import {
  Card,
  CategoryIcon,
  IconButton,
  ProgressBar,
  SectionHeading,
  TONE_TEXT,
  btnPrimary,
  btnQuiet,
  btnSecondary,
  fieldClass,
  labelClass,
  linkButton,
} from './ui';

interface BudgetsViewProps {
  budgets: BudgetItem[];
  goals: GoalItem[];
  transactions: TransactionItem[];
  onUpsertBudget: (category: ExpenseCategory, limitAmount: number, month?: string) => Promise<void>;
  onDeleteBudget: (category: ExpenseCategory) => Promise<void>;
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

const GOAL_COLOR: Record<GoalColor, string> = {
  teal: '#90b799',
  sky: '#6d9dbd',
  amber: '#ecb955',
  rose: '#d58064',
  slate: '#b9aa95',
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
  const { statuses, unbudgeted, totalLimit, totalSpent, remaining: totalRemaining } = useMemo(
    () => computeBudgetOverview(budgets, untilToday(transactions), monthKey),
    [budgets, transactions, monthKey]
  );
  const outside = unbudgeted.reduce((sum, u) => sum + u.spent, 0);
  const totalPct = totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0;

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
      <Card className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <div>
            <h2 className="text-lg font-medium text-ink-2">
              {totalLimit === 0
                ? 'Pengeluaran bulan ini'
                : totalRemaining >= 0
                  ? 'Sisa anggaran bulan ini'
                  : 'Lewat anggaran bulan ini'}
            </h2>
            <p
              className={`font-display text-3xl font-semibold sm:text-4xl ${
                totalRemaining >= 0 || totalLimit === 0 ? 'text-ink' : 'text-out'
              }`}
            >
              {formatRupiah(Math.abs(totalRemaining))}
            </p>
          </div>
          <p className="text-sm text-ink-2 tabular-nums">
            Terpakai <strong className="text-ink">{formatRupiah(totalSpent)}</strong> dari{' '}
            {formatRupiah(totalLimit)}
          </p>
        </div>
        <ProgressBar
          value={totalPct}
          tone={totalPct > 100 ? 'exceeded' : totalPct >= 80 ? 'warning' : 'safe'}
          label="Total anggaran terpakai"
        />
        <p className="text-sm text-ink-3 tabular-nums">
          {totalLimit === 0 ? 'Belum ada batas anggaran.' : `${totalPct}% terpakai dari batas ${statuses.length} kategori.`}
          {outside > 0 && totalLimit > 0 && ` Termasuk ${formatRupiah(outside)} di kategori tanpa batas.`}
        </p>
      </Card>

      {/* Budgets List */}
      <Card className="space-y-5">
        <SectionHeading
          title={<>Batas per kategori<TitleIkon name="target" /></>}
          description="Batasnya berlaku terus tiap bulan sampai Anda ubah."
          action={
            <button
              type="button"
              aria-expanded={showBudgetForm}
              onClick={() => setShowBudgetForm((v) => !v)}
              className={btnPrimary}
            >
              <Plus className="h-4 w-4" />
              Atur anggaran
            </button>
          }
        />

        {showBudgetForm && (
          <form
            onSubmit={handleSaveBudget}
            className="p-4 rounded-xl bg-sunken grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label
                htmlFor="budget-cat"
                className={labelClass}
              >
                Kategori
              </label>
              <select
                id="budget-cat"
                value={bCat}
                onChange={(e) => setBCat(e.target.value as ExpenseCategory)}
                className={fieldClass}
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
                className={labelClass}
              >
                Batas per bulan (Rp)
              </label>
              <input
                id="budget-limit"
                type="text"
                inputMode="numeric"
                value={groupDigits(bLimit)}
                onChange={(e) => setBLimit(digitsOnly(e.target.value))}
                className={`${fieldClass} tabular-nums`}
                required
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className={btnPrimary}
              >
                Simpan
              </button>
              <button
                type="button"
                onClick={() => setShowBudgetForm(false)}
                className={btnQuiet}
              >
                Batal
              </button>
            </div>
          </form>
        )}

        {statuses.length === 0 && unbudgeted.length === 0 ? (
          <p className="text-sm text-ink-3 py-8 text-center">
            Belum ada anggaran bulanan. Klik &ldquo;Atur anggaran&rdquo; untuk memulai.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {statuses.map(({ budget, spent, remaining, percentage, status }) => {
              const isEditing = editingBudgetId === budget.id;

              return (
                <div key={budget.id} className="space-y-3 rounded-xl border-2 border-line-strong bg-sunken/60 p-4">
                  <div className="flex items-center gap-3">
                    <CategoryIcon category={budget.category} />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-base font-medium text-ink">{budget.category}</h3>
                      <p className={`text-sm font-semibold tabular-nums ${TONE_TEXT[status]}`}>
                        {remaining >= 0
                          ? `Sisa ${formatRupiah(remaining, true)}`
                          : `Lewat ${formatRupiah(Math.abs(remaining), true)}`}
                      </p>
                    </div>
                    <div className="-mr-2 flex self-start">
                      <IconButton
                        aria-label={`Ubah batas ${budget.category}`}
                        onClick={() => {
                          setEditingBudgetId(budget.id);
                          setEditBudgetVal(String(budget.limitAmount));
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </IconButton>
                      <IconButton
                        tone="danger"
                        aria-label={`Hapus anggaran ${budget.category}`}
                        onClick={() =>
                          askRemoval({
                            title: `Hapus batas ${budget.category}?`,
                            body: 'Hanya batasnya yang dihapus. Catatan pengeluarannya tetap ada.',
                            run: () => void onDeleteBudget(budget.category),
                          })
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </IconButton>
                    </div>
                  </div>

                  <ProgressBar
                    value={percentage}
                    tone={status}
                    label={`Anggaran ${budget.category} terpakai`}
                  />

                  {isEditing ? (
                    <form
                      className="flex items-center gap-2 pt-1"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const n = Number(editBudgetVal);
                        if (n > 0) await onUpsertBudget(budget.category, n, monthKey);
                        setEditingBudgetId(null);
                      }}
                    >
                      <input
                        type="text"
                        inputMode="numeric"
                        autoFocus
                        value={groupDigits(editBudgetVal)}
                        aria-label={`Batas baru untuk ${budget.category}`}
                        onChange={(e) =>
                          setEditBudgetVal(digitsOnly(e.target.value))
                        }
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border-2 border-line-strong bg-surface text-base sm:text-sm text-ink tabular-nums"
                      />
                      <button
                        type="submit"
                        aria-label="Simpan batas baru"
                        className="p-2.5 rounded-xl border-2 border-cta-edge bg-cta text-on-tint hover:bg-cta-strong"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingBudgetId(null)}
                        aria-label="Batal ubah batas"
                        className="p-2.5 rounded-xl border-2 border-line-strong text-ink-2 hover:bg-sunken-strong"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <p className="text-xs text-ink-3 tabular-nums">
                      {formatRupiah(spent)} dari {formatRupiah(budget.limitAmount)} ({percentage}%)
                    </p>
                  )}
                </div>
              );
            })}
            {unbudgeted.map(({ category, spent }) => (
              <div key={category} className="flex items-center gap-3 rounded-xl border-2 border-dashed border-line-strong p-4">
                <CategoryIcon category={category} />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-medium text-ink">{category}</h3>
                  <p className="text-sm text-ink-2 tabular-nums">Terpakai {formatRupiah(spent)}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setBCat(category);
                      setBLimit('');
                      setShowBudgetForm(true);
                      requestAnimationFrame(() => document.getElementById('budget-limit')?.focus());
                    }}
                    className={linkButton}
                  >
                    Pasang batas
                    <span className="sr-only">{category}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Savings Goals / Kantong Tabungan */}
      <Card className="space-y-5">
        <SectionHeading
          title={<>Kantong tabungan<TitleIkon name="celeng" /></>}
          description="Sisihkan uang untuk tiap tujuan. Uangnya tetap di akun Anda, jadi saldo akun tidak berkurang."
          action={
            <button
              type="button"
              aria-expanded={showGoalForm}
              onClick={() => setShowGoalForm((v) => !v)}
              className={btnSecondary}
            >
              <Plus className="h-4 w-4" />
              Tambah kantong
            </button>
          }
        />

        {showGoalForm && (
          <form
            onSubmit={handleSaveGoal}
            className="p-4 rounded-xl bg-sunken grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label htmlFor="goal-name" className={labelClass}>
                Nama tujuan
              </label>
              <input
                id="goal-name"
                type="text"
                value={gName}
                onChange={(e) => setGName(e.target.value)}
                placeholder="Misal: Dana Pendidikan"
                className={fieldClass}
                required
              />
            </div>
            <div>
              <label htmlFor="goal-target" className={labelClass}>
                Target (Rp)
              </label>
              <input
                id="goal-target"
                type="text"
                inputMode="numeric"
                value={groupDigits(gTarget)}
                onChange={(e) => setGTarget(digitsOnly(e.target.value))}
                className={`${fieldClass} tabular-nums`}
                required
              />
            </div>
            <div>
              <label htmlFor="goal-current" className={labelClass}>
                Saldo awal (Rp)
              </label>
              <input
                id="goal-current"
                type="text"
                inputMode="numeric"
                value={groupDigits(gCurrent)}
                onChange={(e) => setGCurrent(digitsOnly(e.target.value))}
                placeholder="0"
                className={`${fieldClass} tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="goal-deadline" className={labelClass}>
                Target tanggal
              </label>
              <input
                id="goal-deadline"
                type="date"
                value={gDeadline}
                onChange={(e) => setGDeadline(e.target.value)}
                className={fieldClass}
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={gColor}
                aria-label="Warna kantong tabungan"
                onChange={(e) => setGColor(e.target.value as GoalColor)}
                className="px-2 py-2.5 rounded-xl border-2 border-line-strong bg-surface text-sm text-ink"
              >
                <option value="teal">Hijau</option>
                <option value="sky">Biru</option>
                <option value="amber">Kuning</option>
                <option value="rose">Merah</option>
                <option value="slate">Abu</option>
              </select>
              <button
                type="submit"
                className={btnPrimary}
              >
                Simpan
              </button>
            </div>
          </form>
        )}

        {goals.length === 0 ? (
          <p className="text-sm text-ink-3 py-6 text-center">
            Belum ada kantong tabungan. Buat satu untuk mulai menabung dengan terarah.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {goals.map((goal) => {
              const pct =
                goal.targetAmount > 0
                  ? Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100))
                  : 0;
              return (
                <div
                  key={goal.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border-2 border-edge bg-sunken/60 p-5 shadow-card"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-lg font-medium text-ink">{goal.name}</h3>
                        <p className="text-xs text-ink-3">
                          {goal.deadline ? `Target ${formatDateId(goal.deadline)}` : 'Tanpa tenggat'}
                        </p>
                      </div>
                      <IconButton
                        tone="danger"
                        aria-label={`Hapus kantong ${goal.name}`}
                        onClick={() =>
                          askRemoval({
                            title: `Hapus kantong ${goal.name}?`,
                            body: `Kantong berisi ${formatRupiah(goal.currentAmount)} ini tidak bisa dikembalikan. Saldo akun tidak berubah.`,
                            run: () => void onDeleteGoal(goal.id),
                          })
                        }
                        className="-mt-1.5 -mr-1.5"
                      >
                        <Trash2 className="h-4 w-4" />
                      </IconButton>
                    </div>
                    <div className="flex items-end justify-between gap-3">
                      <p className="font-display text-2xl leading-tight font-semibold text-ink">
                        {formatRupiah(goal.currentAmount)}
                        <span className="block font-sans text-sm font-normal text-ink-2">
                          dari {formatRupiah(goal.targetAmount)}
                        </span>
                      </p>
                      <PiggyBank color={goal.color in GOAL_COLOR ? goal.color : 'teal'} className="-mt-6 -mb-1 h-24 shrink-0" />
                    </div>
                    <ProgressBar
                      value={pct}
                      color={GOAL_COLOR[goal.color] ?? GOAL_COLOR.teal}
                      label={`Kantong ${goal.name} terisi`}
                    />
                    <p className="text-xs text-ink-2 tabular-nums">
                      Terisi {pct}%
                    </p>
                  </div>

                  {depositId === goal.id ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const add = Number(depositVal);
                        setDepositId(null);
                        setDepositVal('');
                        if (add > 0) await onUpdateGoalAmount(goal.id, goal.currentAmount + add);
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        inputMode="numeric"
                        autoFocus
                        value={groupDigits(depositVal)}
                        placeholder="Nominal +"
                        aria-label={`Tambah saldo untuk ${goal.name}`}
                        onChange={(e) => setDepositVal(digitsOnly(e.target.value))}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border-2 border-line-strong bg-surface text-base sm:text-sm text-ink tabular-nums"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-xl border-2 border-cta-edge bg-cta text-on-tint font-display text-[15px] font-medium hover:bg-cta-strong"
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
                        className="p-2.5 rounded-xl border-2 border-line-strong text-ink-2 hover:bg-sunken-strong"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDepositId(goal.id);
                        setDepositVal('');
                      }}
                      className={`${btnPrimary} self-start px-3.5 py-1.5`}
                    >
                      <Plus className="h-4 w-4" />
                      Isi kantong
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
