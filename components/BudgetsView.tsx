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
import type { BudgetItem, Category, TransactionItem } from '@/lib/types';
import { CategorySheet, RemoveCategorySheet } from './CategorySheet';
import { Ikon, TitleIkon } from './Ikon';
import { Pockets } from './Pockets';
import { askRemoval } from './Sheet';
import { useStore } from './StoreProvider';
import type { TransferDraft } from './TransactionModal';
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
  transactions: TransactionItem[];
  onToast: (message: string) => void;
  onAddGoal: React.ComponentProps<typeof Pockets>['onAdd'];
  onTransfer: (draft: TransferDraft) => void;
  onDeleteGoal: (id: string, into?: string) => void;
}

export function BudgetsView({
  budgets,
  transactions,
  onToast,
  onAddGoal,
  onTransfer,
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

      <Pockets onAdd={onAddGoal} onTransfer={onTransfer} onDelete={onDeleteGoal} />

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
