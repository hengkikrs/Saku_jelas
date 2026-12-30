'use client';

import React, { useMemo, useState } from 'react';
import { ArrowDownToLine, Plus, Trash2 } from 'lucide-react';
import { accountBalances, goalTotal, placeName, pocketBalances, pocketIdOf, pocketRef } from '@/lib/accounts';
import { digitsOnly, formatDateId, formatRupiah, getTodayDateStr, groupDigits } from '@/lib/finance-utils';
import { BLUEPRINT_LIMITS, type GoalColor, type GoalItem } from '@/lib/types';
import { AccountSelect } from './AccountSelect';
import { TitleIkon } from './Ikon';
import { PiggyBank } from './Mascot';
import { ConfirmSheet, askRemoval } from './Sheet';
import { useStore, type GoalInput } from './StoreProvider';
import type { TransferDraft } from './TransactionModal';
import { Card, IconButton, ProgressBar, SectionHeading, btnPrimary, btnSecondary, fieldClass, labelClass, linkButton } from './ui';

const GOAL_COLOR: Record<GoalColor, string> = {
  teal: '#90b799',
  sky: '#6d9dbd',
  amber: '#ecb955',
  rose: '#d58064',
  slate: '#b9aa95',
};

/** Isi pertama kantong baru dan akun yang membayarnya */
export interface FirstFill {
  from: string;
  amount: number;
}

interface PocketsProps {
  /** false bila pengguna kembali ke form karena saldo akunnya tidak cukup */
  onAdd: (goal: GoalInput, first: FirstFill | null) => Promise<boolean>;
  onTransfer: (draft: TransferDraft) => void;
  onDelete: (id: string, into?: string) => void;
}

/** Kantong tabungan. Setorannya diambil dari akun, jadi saldo akun berkurang sebesar isi kantongnya. */
export function Pockets({ onAdd, onTransfer, onDelete }: PocketsProps) {
  const { goals, wealth, transactions } = useStore();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<GoalItem | null>(null);
  const today = getTodayDateStr();
  const inside = useMemo(() => pocketBalances(wealth.transfers, today), [wealth.transfers, today]);
  const balances = useMemo(() => accountBalances(wealth, transactions, today), [wealth, transactions, today]);
  const richest = wealth.accounts.reduce((a, b) => (balances.get(b.id)! > balances.get(a.id)! ? b : a)).id;
  /** Setoran terakhir ke kantong itu, dari daftar yang sudah urut dari yang terbaru */
  const lastFill = (goal: GoalItem) =>
    wealth.transfers.find((t) => t.to === pocketRef(goal.id) && t.date <= today && !pocketIdOf(t.from));
  const usualAccount = (goal: GoalItem) => {
    const from = lastFill(goal)?.from;
    return wealth.accounts.some((a) => a.id === from) ? from! : richest;
  };

  return (
    <Card id="kantong" className="scroll-mt-28 space-y-5">
      <SectionHeading
        title={<>Kantong tabungan<TitleIkon name="celeng" /></>}
        description="Sisihkan uang untuk tiap tujuan. Setorannya diambil dari akun yang Anda pilih dan bisa diambil lagi kapan saja."
        action={
          <button type="button" aria-expanded={adding} onClick={() => setAdding((v) => !v)} className={btnSecondary}>
            <Plus className="h-4 w-4" />
            Tambah kantong
          </button>
        }
      />

      {adding && <PocketForm account={richest} onAdd={onAdd} onDone={() => setAdding(false)} />}

      {goals.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-3">
          Belum ada kantong tabungan. Buat satu untuk mulai menabung dengan terarah.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {goals.map((goal) => {
            const total = goalTotal(goal, inside);
            const taken = inside.get(goal.id) ?? 0;
            const pct = goal.targetAmount > 0 ? Math.max(0, Math.min(100, Math.round((total / goal.targetAmount) * 100))) : 0;
            const last = lastFill(goal);
            return (
              <div
                key={goal.id}
                data-pocket={goal.name}
                className="flex flex-col justify-between gap-4 rounded-2xl border-2 border-edge bg-sunken/60 p-5 shadow-card"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-lg font-medium break-words text-ink">{goal.name}</h3>
                      <p className="text-xs text-ink-3">
                        {goal.deadline ? `Target ${formatDateId(goal.deadline)}` : 'Tanpa tenggat'}
                      </p>
                    </div>
                    <IconButton
                      tone="danger"
                      aria-label={`Hapus kantong ${goal.name}`}
                      onClick={() =>
                        taken > 0
                          ? setRemoving(goal)
                          : askRemoval({
                              title: `Hapus kantong ${goal.name}?`,
                              body: total > 0
                                ? `Kantong berisi ${formatRupiah(total)} ini tidak bisa dikembalikan. Saldo akun tidak berubah.`
                                : 'Kantong ini kosong, jadi saldo akun tidak berubah.',
                              run: () => onDelete(goal.id),
                            })
                      }
                      className="-mt-1.5 -mr-1.5"
                    >
                      <Trash2 className="h-4 w-4" />
                    </IconButton>
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <p className="shrink-0 font-display text-2xl leading-tight font-semibold text-ink">
                      {formatRupiah(total)}
                      <span className="block font-sans text-sm font-normal text-ink-2">
                        dari {formatRupiah(goal.targetAmount)}
                      </span>
                    </p>
                    <PiggyBank color={goal.color in GOAL_COLOR ? goal.color : 'teal'} className="-mt-6 -mb-1 h-24 min-w-0 object-contain object-bottom" />
                  </div>
                  <ProgressBar
                    value={pct}
                    color={GOAL_COLOR[goal.color] ?? GOAL_COLOR.teal}
                    label={`Kantong ${goal.name} terisi`}
                  />
                  <p className="text-xs text-ink-2 tabular-nums">
                    Terisi {pct}%
                    {last && `. Terakhir ${formatRupiah(last.amount)} dari ${placeName(last.from, { ...wealth, goals })}, ${formatDateId(last.date)}`}
                  </p>
                  {goal.currentAmount > 0 && (
                    <div className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
                      <p>
                        {formatRupiah(goal.currentAmount)} belum dicatat dari akun mana, jadi saldo akunnya belum berkurang.
                      </p>
                      <button
                        type="button"
                        aria-label={`Pilih akun asal uang di kantong ${goal.name}`}
                        onClick={() =>
                          onTransfer({ from: usualAccount(goal), to: pocketRef(goal.id), amount: goal.currentAmount, settles: true })
                        }
                        className={linkButton}
                      >
                        Pilih akunnya
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-label={`Isi kantong ${goal.name}`}
                    onClick={() => onTransfer({ from: usualAccount(goal), to: pocketRef(goal.id) })}
                    className={`${btnPrimary} px-3.5 py-1.5`}
                  >
                    <Plus className="h-4 w-4" />
                    Isi kantong
                  </button>
                  {taken > 0 && (
                    <button
                      type="button"
                      aria-label={`Ambil uang dari kantong ${goal.name}`}
                      onClick={() => onTransfer({ from: pocketRef(goal.id), to: usualAccount(goal) })}
                      className={`${btnSecondary} px-3.5 py-1.5`}
                    >
                      <ArrowDownToLine className="h-4 w-4" />
                      Ambil
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {removing && (
        <RemovePocketSheet
          goal={removing}
          amount={inside.get(removing.id) ?? 0}
          account={usualAccount(removing)}
          onConfirm={(into) => onDelete(removing.id, into)}
          onClose={() => setRemoving(null)}
        />
      )}
    </Card>
  );
}

function PocketForm({
  account,
  onAdd,
  onDone,
}: {
  account: string;
  onAdd: PocketsProps['onAdd'];
  onDone: () => void;
}) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [first, setFirst] = useState('');
  const [from, setFrom] = useState(account);
  const [deadline, setDeadline] = useState('');
  const [color, setColor] = useState<GoalColor>('teal');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAmount = Number(target);
    if (!name.trim() || targetAmount <= 0) return;
    const amount = Number(first);
    const done = await onAdd({ name: name.trim(), targetAmount, deadline, color }, amount > 0 ? { from, amount } : null);
    if (done) onDone();
  };

  return (
    <form onSubmit={submit} className="grid grid-cols-1 items-end gap-3 rounded-xl bg-sunken p-4 sm:grid-cols-2 lg:grid-cols-3">
      <div>
        <label htmlFor="goal-name" className={labelClass}>
          Nama tujuan
        </label>
        <input
          id="goal-name"
          type="text"
          value={name}
          maxLength={BLUEPRINT_LIMITS.goalNameMax}
          onChange={(e) => setName(e.target.value)}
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
          value={groupDigits(target)}
          onChange={(e) => setTarget(digitsOnly(e.target.value))}
          className={`${fieldClass} tabular-nums`}
          required
        />
      </div>
      <div>
        <label htmlFor="goal-deadline" className={labelClass}>
          Target tanggal
        </label>
        <input
          id="goal-deadline"
          type="date"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
          className={fieldClass}
        />
      </div>
      <div>
        <label htmlFor="goal-current" className={labelClass}>
          Isi pertama (opsional)
        </label>
        <input
          id="goal-current"
          type="text"
          inputMode="numeric"
          value={groupDigits(first)}
          onChange={(e) => setFirst(digitsOnly(e.target.value))}
          placeholder="0"
          className={`${fieldClass} tabular-nums`}
        />
      </div>
      <AccountSelect id="goal-from" label="Ambil dari akun" value={from} onChange={setFrom} disabled={!Number(first)} />
      <div className="flex items-center gap-2">
        <select
          value={color}
          aria-label="Warna kantong tabungan"
          onChange={(e) => setColor(e.target.value as GoalColor)}
          className="flex-1 rounded-xl border-2 border-line-strong bg-surface px-2 py-2.5 text-sm text-ink"
        >
          <option value="teal">Hijau</option>
          <option value="sky">Biru</option>
          <option value="amber">Kuning</option>
          <option value="rose">Merah</option>
          <option value="slate">Abu</option>
        </select>
        <button type="submit" className={btnPrimary}>
          Simpan
        </button>
      </div>
    </form>
  );
}

function RemovePocketSheet({
  goal,
  amount,
  account,
  onConfirm,
  onClose,
}: {
  goal: GoalItem;
  amount: number;
  account: string;
  onConfirm: (into: string) => void;
  onClose: () => void;
}) {
  const [into, setInto] = useState(account);
  return (
    <ConfirmSheet
      title={`Hapus kantong ${goal.name}?`}
      confirmLabel="Hapus kantong"
      onConfirm={() => onConfirm(into)}
      onClose={onClose}
    >
      <p>{formatRupiah(amount)} di kantong ini kembali ke akun Anda dan tidak lagi dihitung sebagai tabungan.</p>
      <AccountSelect id="goal-into" label="Kembalikan ke akun" value={into} onChange={setInto} />
    </ConfirmSheet>
  );
}
