'use client';

import React, { useMemo, useState } from 'react';
import { Check, Pencil, Plus, Trash2, Undo2, X } from 'lucide-react';
import {
  computeBudgetOverview,
  digitsOnly,
  formatDateId,
  formatRupiah,
  getCurrentMonthKey,
  groupDigits,
  untilToday,
} from '@/lib/finance-utils';
import { FALLBACK } from '@/lib/categories';
import type { BudgetItem, Category, GoalColor, GoalItem, TransactionItem } from '@/lib/types';
import { CategorySheet, RemoveCategorySheet } from './CategorySheet';
import { Ikon, TitleIkon } from './Ikon';
import { PiggyBank } from './Mascot';
import { askRemoval } from './Sheet';
import { useStore } from './StoreProvider';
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
  onToast: (message: string) => void;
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
  onToast,
  onAddGoal,
  onUpdateGoalAmount,
  onDeleteGoal,
}: BudgetsViewProps) {
  const { categories, upsertBudget, deleteBudget, saveCategory, deleteCategory, restoreCategory } = useStore();
  const monthKey = getCurrentMonthKey();
  const { statuses, unbudgeted, totalLimit, totalSpent, remaining: totalRemaining } = useMemo(
    () => computeBudgetOverview(budgets, untilToday(transactions), monthKey),
    [budgets, transactions, monthKey]
  );
  const outside = unbudgeted.reduce((sum, u) => sum + u.spent, 0);
  const totalPct = totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0;

  const limitOf = (category?: Category) => statuses.find((s) => s.budget.category === category)?.budget.limitAmount ?? 0;
  const spentIn = new Map(unbudgeted.map((u) => [u.category, u.spent]));
  /** Kategori tanpa batas, yang sudah terpakai bulan ini lebih dulu */
  const open = categories.expense
    .filter((c) => !statuses.some((s) => s.budget.category === c))
    .map((category) => ({ category, spent: spentIn.get(category) ?? 0 }))
    .sort((a, b) => b.spent - a.spent);
  const [editing, setEditing] = useState<{ category?: Category; focus: 'name' | 'limit' } | null>(null);
  const [removing, setRemoving] = useState<Category | null>(null);

  const attempt = async (job: Promise<void>, done: string) => {
    try {
      await job;
      onToast(done);
    } catch {
      onToast('Belum berhasil. Periksa koneksi internet, lalu coba lagi.');
    }
  };
  const removeLimit = (category: Category) =>
    void attempt(deleteBudget(category), `Batas ${categories.name(category)} dihapus.`);

  const actions = (category: Category, limited: boolean) => {
    const name = categories.name(category);
    const fixed = category === FALLBACK;
    if (fixed && !limited) return null;
    return (
      <div className="-mr-1.5 flex self-start max-[359px]:*:w-8 sm:-mr-2">
        <IconButton aria-label={`Ubah ${name}`} onClick={() => setEditing({ category, focus: fixed ? 'limit' : 'name' })}>
          <Pencil className="h-4 w-4" />
        </IconButton>
        <IconButton
          tone="danger"
          aria-label={fixed ? `Hapus batas ${name}` : `Hapus ${name}`}
          onClick={() =>
            fixed
              ? askRemoval({
                  title: `Hapus batas ${name}?`,
                  body: 'Hanya batasnya yang dihapus. Kategori dan catatan pengeluarannya tetap ada.',
                  run: () => removeLimit(category),
                })
              : setRemoving(category)
          }
        >
          <Trash2 className="h-4 w-4" />
        </IconButton>
      </div>
    );
  };

  // Goal form state
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [gName, setGName] = useState('');
  const [gTarget, setGTarget] = useState('');
  const [gCurrent, setGCurrent] = useState('');
  const [gDeadline, setGDeadline] = useState('');
  const [gColor, setGColor] = useState<GoalColor>('teal');
  const [depositId, setDepositId] = useState<string | null>(null);
  const [depositVal, setDepositVal] = useState('');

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

      {/* Kategori dan batasnya */}
      <Card className="space-y-5">
        <SectionHeading
          title={<>Kategori dan batasnya<TitleIkon name="target" /></>}
          description="Batasnya berlaku terus tiap bulan sampai Anda ubah."
          action={
            <button type="button" onClick={() => setEditing({ focus: 'name' })} className={btnPrimary}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah kategori
            </button>
          }
        />

        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
          {statuses.map(({ budget, spent, remaining, percentage, status }) => {
            const name = categories.name(budget.category);
            return (
              <div key={budget.id} className="space-y-3 rounded-xl border-2 border-line-strong bg-sunken/60 p-3 sm:p-4">
                <div className="flex items-center gap-2.5 sm:gap-3">
                  <CategoryIcon category={budget.category} />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base leading-snug font-medium break-words text-ink">{name}</h3>
                    <p className={`text-sm font-semibold tabular-nums ${TONE_TEXT[status]}`}>
                      {remaining >= 0
                        ? `Sisa ${formatRupiah(remaining, true)}`
                        : `Lewat ${formatRupiah(Math.abs(remaining), true)}`}
                    </p>
                  </div>
                  {actions(budget.category, true)}
                </div>
                <ProgressBar value={percentage} tone={status} label={`Anggaran ${name} terpakai`} />
                <p className="text-xs text-ink-3 tabular-nums">
                  {formatRupiah(spent)} dari {formatRupiah(budget.limitAmount)} ({percentage}%)
                </p>
              </div>
            );
          })}
          {open.map(({ category, spent }) => (
            <div
              key={category}
              className="flex items-center gap-2.5 rounded-xl border-2 border-dashed border-line-strong p-3 sm:gap-3 sm:px-4"
            >
              <CategoryIcon category={category} />
              <div className="min-w-0 flex-1">
                <h3 className="text-base leading-snug font-medium break-words text-ink">{categories.name(category)}</h3>
                <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink-2 tabular-nums">
                  {spent > 0 && <span>Terpakai {formatRupiah(spent)}</span>}
                  <button type="button" onClick={() => setEditing({ category, focus: 'limit' })} className={linkButton}>
                    Pasang batas
                    <span className="sr-only">{categories.name(category)}</span>
                  </button>
                </p>
              </div>
              {actions(category, false)}
            </div>
          ))}
        </div>

        {categories.removed.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4 text-sm text-ink-2">
            <span>Kategori bawaan yang dihapus:</span>
            {categories.removed.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-label={`Kembalikan ${c.name}`}
                onClick={() => {
                  restoreCategory(c.id);
                  onToast(`Kategori ${c.name} kembali beserta catatan lamanya.`);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border-2 border-line-strong px-2.5 py-0.5 text-ink hover:bg-sunken"
              >
                <Ikon name={c.icon} className="h-5 w-5" />
                {c.name}
                <Undo2 className="h-3.5 w-3.5 text-ink-3" aria-hidden="true" />
              </button>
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

      {editing && (
        <CategorySheet
          category={editing.category}
          focus={editing.focus}
          limit={limitOf(editing.category)}
          onSave={async (id, input, limit) => {
            const old = limitOf(id);
            if (limit > 0 && limit !== old) await upsertBudget(id, limit, monthKey);
            if (limit === 0 && old > 0) await deleteBudget(id);
            if (input) saveCategory(id, input);
            onToast(editing.category ? 'Perubahan kategori disimpan.' : `Kategori ${input?.name} ditambahkan.`);
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <RemoveCategorySheet
          category={removing}
          count={transactions.filter((t) => t.category === removing).length}
          limit={limitOf(removing)}
          onRemove={(into) => {
            const count = transactions.filter((t) => t.category === removing).length;
            const moved = count > 0 ? ` ${count} catatan pindah ke ${categories.name(into)}.` : '';
            void attempt(deleteCategory(removing, into), `Kategori ${categories.name(removing)} dihapus.${moved}`);
          }}
          onRemoveLimit={() => removeLimit(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
