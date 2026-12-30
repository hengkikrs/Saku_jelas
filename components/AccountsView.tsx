'use client';

import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { ACCOUNT_KINDS, MAIN_ACCOUNT, accountBalances, overdraftOf, savedAmount } from '@/lib/accounts';
import { computeSummary, formatRupiah, getTodayDateStr, untilToday } from '@/lib/finance-utils';
import type { AccountItem, TransferItem } from '@/lib/types';
import { AccountSheet } from './AccountSheet';
import { TitleIkon } from './Ikon';
import { ConfirmSheet } from './Sheet';
import { useStore } from './StoreProvider';
import type { TransferDraft } from './TransactionModal';
import { TransferRow } from './TransactionRow';
import { AccountIcon, Card, FitText, IconButton, SectionHeading, btnPrimary, btnSecondary, linkButton } from './ui';

function CopyNumber({ account }: { account: AccountItem }) {
  const [copied, setCopied] = useState(false);
  return (
    <IconButton
      aria-label={copied ? 'Nomor tersalin' : `Salin nomor ${account.name}`}
      title="Salin nomor"
      className="h-8 w-8"
      onClick={() => {
        void navigator.clipboard?.writeText(account.number.replace(/[\s-]/g, '')).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1800);
        });
      }}
    >
      {copied ? <Check className="h-4 w-4 text-in" /> : <Copy className="h-4 w-4" />}
    </IconButton>
  );
}

export function AccountsView({
  onTransfer,
  onEditTransfer,
  onDeleteTransfer,
  onShowTransactions,
}: {
  onTransfer: (draft?: TransferDraft) => void;
  onEditTransfer: (transfer: TransferItem) => void;
  onDeleteTransfer: (id: string) => void;
  onShowTransactions: (accountId: string) => void;
}) {
  const { wealth, transactions, goals, wealthSynced, mode, saveAccount, deleteAccount } = useStore();
  const [editing, setEditing] = useState<AccountItem | 'new' | null>(null);
  const [removing, setRemoving] = useState<AccountItem | null>(null);
  const balances = useMemo(() => accountBalances(wealth, transactions, getTodayDateStr()), [wealth, transactions]);
  const total = [...balances.values()].reduce((sum, v) => sum + v, 0);
  const overdraft = overdraftOf(balances);
  const { totalIncome, totalExpense } = useMemo(() => computeSummary(untilToday(transactions)), [transactions]);
  const opening = wealth.accounts.reduce((sum, a) => sum + a.opening, 0);
  const { accounts, transfers } = wealth;
  const inPockets = savedAmount(untilToday(transfers));
  const single = accounts.length < 2;
  /** Transfer butuh dua tempat, dan kantong tabungan termasuk */
  const alone = single && goals.length === 0;
  /** Akun lain yang saldonya terbesar, untuk menutup akun yang minus */
  const richest = (id: string) =>
    accounts.filter((a) => a.id !== id).sort((a, b) => balances.get(b.id)! - balances.get(a.id)!)[0].id;

  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="text-lg font-medium text-ink-2">Total saldo di {accounts.length} akun</h2>
          <FitText max={42} className={`font-display leading-tight font-semibold ${total < 0 ? 'text-out' : 'text-ink'}`}>
            {formatRupiah(total)}
          </FitText>
          <p className="mt-1 text-sm text-ink-2 tabular-nums">
            Saldo awal {formatRupiah(opening)}, ditambah uang masuk {formatRupiah(totalIncome)}, dikurangi uang keluar{' '}
            {formatRupiah(totalExpense)}
            {inPockets !== 0 && ` dan ${formatRupiah(inPockets)} yang disimpan di kantong tabungan`}.
          </p>
          {overdraft > 0 && (
            <p className="mt-1 text-sm font-semibold text-out">
              Sudah dikurangi {formatRupiah(overdraft)} dari akun yang minus, dan itu dihitung sebagai utang.
            </p>
          )}
          <p className="mt-1 text-sm text-ink-3">
            {mode === 'cloud' && wealthSynced
              ? 'Daftar akun ikut tersimpan di akun Google Anda.'
              : 'Daftar akun tersimpan di perangkat ini.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => setEditing('new')} className={btnPrimary}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah akun
          </button>
          <button type="button" onClick={() => onTransfer()} disabled={alone} className={btnSecondary}>
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            Transfer
          </button>
        </div>
      </Card>

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {accounts.map((a) => {
          const balance = balances.get(a.id) ?? 0;
          return (
            <li key={a.id} className="flex">
              <Card aria-label={`Akun ${a.name}`} className="flex w-full min-w-0 flex-col p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <AccountIcon kind={a.kind} className="h-12 w-12" />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-lg leading-tight font-semibold text-ink">{a.name}</h3>
                    <p className="text-sm text-ink-3">
                      {ACCOUNT_KINDS[a.kind].label}
                      {a.id === MAIN_ACCOUNT && ', akun utama'}
                    </p>
                  </div>
                  <div className="-mt-1 -mr-2 flex">
                    <IconButton aria-label={`Ubah akun ${a.name}`} onClick={() => setEditing(a)}>
                      <Pencil className="h-4 w-4" />
                    </IconButton>
                    {a.id !== MAIN_ACCOUNT && (
                      <IconButton tone="danger" aria-label={`Hapus akun ${a.name}`} onClick={() => setRemoving(a)}>
                        <Trash2 className="h-4 w-4" />
                      </IconButton>
                    )}
                  </div>
                </div>
                <FitText max={28} className={`mt-3 font-display font-semibold ${balance < 0 ? 'text-out' : 'text-ink'}`}>
                  {formatRupiah(balance)}
                </FitText>
                {balance < 0 && (
                  <div className="mt-2 rounded-xl bg-out-soft px-3 py-2 text-sm text-out">
                    <p>Saldonya minus, jadi dihitung sebagai utang.</p>
                    {!single && (
                      <button
                        type="button"
                        onClick={() => onTransfer({ from: richest(a.id), to: a.id, amount: -balance })}
                        className={linkButton}
                      >
                        Ambil dari akun lain
                      </button>
                    )}
                  </div>
                )}
                {(a.holder || a.number) && (
                  <div className="mt-2 flex items-center gap-2 rounded-xl bg-sunken py-1.5 pr-1.5 pl-3">
                    <div className="min-w-0 flex-1 text-sm">
                      {a.number && <p className="truncate font-semibold text-ink tabular-nums">{a.number}</p>}
                      {a.holder && <p className="truncate text-ink-2">{a.holder}</p>}
                    </div>
                    {a.number && <CopyNumber account={a} />}
                  </div>
                )}
                <div className="mt-auto flex flex-wrap gap-x-5 gap-y-1 pt-3">
                  <button type="button" onClick={() => onShowTransactions(a.id)} className={linkButton}>
                    Lihat catatan
                  </button>
                  {!alone && (
                    <button type="button" onClick={() => onTransfer({ from: a.id })} className={linkButton}>
                      Transfer dari sini
                    </button>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
        <li className="flex">
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="flex min-h-32 w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-line-strong p-5 text-ink-2 transition-colors hover:bg-sunken hover:text-ink"
          >
            <Plus className="h-6 w-6" aria-hidden="true" />
            <span className="font-display text-base font-medium">Akun baru</span>
            <span className="text-sm text-ink-3">Bank, e-wallet, atau dompet lain</span>
          </button>
        </li>
      </ul>

      <Card className="overflow-hidden p-0 sm:p-0">
        <SectionHeading
          title={<>Riwayat transfer<TitleIkon name="transfer" /></>}
          description="Pindah uang antar akun sendiri dan setoran kantong tabungan, tidak dihitung sebagai pemasukan atau pengeluaran."
          className="px-4 pt-5 pb-3 sm:px-6"
        />
        {transfers.length === 0 ? (
          <p className="border-t border-line px-6 py-8 text-center text-sm text-ink-3">
            {alone
              ? 'Tambahkan akun kedua dulu, lalu Anda bisa memindahkan uang di antaranya.'
              : 'Belum ada transfer. Pilih Transfer untuk memindahkan uang antar akun.'}
          </p>
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {transfers.map((t) => (
              <TransferRow key={t.id} transfer={t} onEdit={onEditTransfer} onDelete={onDeleteTransfer} />
            ))}
          </ul>
        )}
      </Card>

      {editing && (
        <AccountSheet
          account={editing === 'new' ? null : editing}
          balance={editing === 'new' ? 0 : (balances.get(editing.id) ?? 0)}
          onSave={(input) => saveAccount(input, editing === 'new' ? undefined : editing.id)}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <ConfirmSheet
          title={`Hapus akun ${removing.name}?`}
          confirmLabel="Hapus akun"
          onConfirm={() => deleteAccount(removing.id)}
          onClose={() => setRemoving(null)}
        >
          <p>
            Saldo {formatRupiah(balances.get(removing.id) ?? 0)} dan catatan di akun ini pindah ke {accounts[0].name}, jadi
            total uang Anda tidak berubah.
          </p>
          <p>Kalau uangnya memang sudah tidak ada, ubah dulu nominalnya menjadi 0.</p>
        </ConfirmSheet>
      )}
    </div>
  );
}
