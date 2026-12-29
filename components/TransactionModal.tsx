'use client';

import React, { useEffect, useState } from 'react';
import { ArrowDownUp, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  BLUEPRINT_LIMITS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  type Category,
  type PaymentMethod,
  type TransactionItem,
  type TransactionType,
  type TransferItem,
} from '@/lib/types';
import { ACCOUNT_KINDS, MAIN_ACCOUNT, accountOf } from '@/lib/accounts';
import { getTodayDateStr } from '@/lib/finance-utils';
import { AccountSelect } from './AccountSelect';
import { PhotoField } from './Photo';
import { PlaceFields, placeFrom, placeToTx, type PlaceValue } from './PlaceFields';
import { hasOpenSheet } from './Sheet';
import { useStore, type PhotoChange, type TransferInput } from './StoreProvider';
import { IconButton, Segmented, btnPrimary, btnQuiet, fieldClass, labelClass } from './ui';

interface TransactionModalProps {
  open: boolean;
  editing: TransactionItem | null;
  /** Form dibuka untuk transfer: yang sedang diubah, atau akun asal transfer baru */
  transfer: TransferItem | { from?: string } | null;
  onClose: () => void;
  onSave: (
    data: Omit<TransactionItem, 'id' | 'ownerId'>,
    editingId?: string,
    photo?: PhotoChange
  ) => Promise<void>;
  onSaveTransfer: (data: TransferInput, editingId?: string) => void;
  onAddAccount: () => void;
}

export function TransactionModal({ open, ...props }: TransactionModalProps) {
  const key = props.editing?.id ?? (props.transfer && 'id' in props.transfer ? props.transfer.id : 'baru');
  return <AnimatePresence>{open && <TransactionModalInner key={key} {...props} />}</AnimatePresence>;
}

function TransactionModalInner({
  editing,
  transfer,
  onClose,
  onSave,
  onSaveTransfer,
  onAddAccount,
}: Omit<TransactionModalProps, 'open'>) {
  const { accounts } = useStore().wealth;
  const editingTransfer = transfer && 'id' in transfer ? transfer : null;
  const past = editing ?? editingTransfer;
  // Yang diubah tidak bisa berganti menjadi transfer, dan sebaliknya
  const [isTransfer, setIsTransfer] = useState(Boolean(transfer));
  const [accountId, setAccountId] = useState(() => accountOf(editing ?? {}, accounts)?.id ?? MAIN_ACCOUNT);
  const [from, setFrom] = useState(transfer?.from ?? accounts[0].id);
  const [to, setTo] = useState(editingTransfer?.to ?? accounts.find((a) => a.id !== from)?.id ?? '');
  const now = new Date();
  const [type, setType] = useState<TransactionType>(editing?.type ?? 'expense');
  const [title, setTitle] = useState(editing?.title ?? '');
  const [merchant, setMerchant] = useState(editing?.merchant ?? '');
  const [amount, setAmount] = useState(past ? String(past.amount) : '');
  const [category, setCategory] = useState<Category>(
    editing?.category ?? 'Makanan & Minuman'
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    editing?.paymentMethod ?? (accounts.length > 1 ? ACCOUNT_KINDS[accounts[0].kind].method : 'QRIS')
  );
  const [methodTouched, setMethodTouched] = useState(Boolean(editing));
  const [place, setPlace] = useState<PlaceValue>(() => placeFrom(editing ?? undefined));
  const [photo, setPhoto] = useState<PhotoChange>(undefined);
  const [date, setDate] = useState(past?.date ?? getTodayDateStr(now));
  const [time, setTime] = useState(
    past?.time ??
      `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  );
  const [notes, setNotes] = useState(past?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const handleTypeChange = (next: TransactionType | 'transfer') => {
    setError(null);
    setIsTransfer(next === 'transfer');
    if (next === 'transfer') return;
    setType(next);
    const allowed: readonly string[] =
      next === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!allowed.includes(category)) {
      setCategory(next === 'income' ? 'Gaji & Usaha' : 'Makanan & Minuman');
    }
  };

  const handleAccountChange = (id: string) => {
    setAccountId(id);
    // Metode bayar menebak dari jenis akunnya sampai pengguna memilih sendiri
    const kind = accounts.find((a) => a.id === id)?.kind;
    if (kind && !methodTouched) setPaymentMethod(ACCOUNT_KINDS[kind].method);
  };

  /** Asal dan tujuan tidak boleh sama: memilih akun di seberang menukar keduanya. */
  const handleRoute = (side: 'from' | 'to', id: string) => {
    if (side === 'from') {
      if (id === to) setTo(from);
      setFrom(id);
    } else {
      if (id === from) setFrom(to);
      setTo(id);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount.replace(/[^\d]/g, ''));
    if (!isTransfer && !title.trim()) {
      setError('Mohon isi nama atau keterangan singkat transaksi.');
      return;
    }
    if (!isTransfer && !merchant.trim()) {
      setError('Mohon isi nama toko, merchant, atau sumber dana.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Nominal harus lebih besar dari Rp 0.');
      return;
    }
    if (parsedAmount > BLUEPRINT_LIMITS.amountMax) {
      setError('Nominal melebihi batas maksimum yang didukung.');
      return;
    }

    if (isTransfer) {
      onSaveTransfer({ from, to, amount: parsedAmount, date, time, notes: notes.trim() }, editingTransfer?.id);
      onClose();
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          type,
          title: title.trim(),
          merchant: merchant.trim(),
          amount: parsedAmount,
          category,
          paymentMethod,
          accountId: accountId === MAIN_ACCOUNT ? undefined : accountId,
          ...placeToTx(place),
          date,
          time,
          notes: notes.trim(),
          receiptSource: editing?.receiptSource ?? 'manual',
          itemsSummary: editing?.itemsSummary ?? '',
        },
        editing?.id,
        photo
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? 'Gagal menyimpan transaksi. Periksa kembali isian Anda.'
          : 'Terjadi kendala saat menyimpan.'
      );
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Foto yang sedang dibesarkan ditutup lebih dulu
      if (e.key === 'Escape' && !hasOpenSheet()) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
          aria-modal="true"
          aria-labelledby="tx-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/55"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg max-h-[92dvh] overflow-x-hidden overflow-y-auto bg-surface rounded-t-2xl sm:rounded-2xl border-2 border-edge"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-line sticky top-0 bg-surface z-10">
              <h2
                id="tx-modal-title"
                className="text-xl font-semibold text-ink"
              >
                {editingTransfer ? 'Ubah transfer' : editing ? 'Ubah transaksi' : 'Catat transaksi'}
              </h2>
              <IconButton onClick={onClose} aria-label="Tutup form transaksi" className="-mr-2">
                <X className="w-5 h-5" />
              </IconButton>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {!editingTransfer && (
                <Segmented<TransactionType | 'transfer'>
                  label="Jenis transaksi"
                  value={isTransfer ? 'transfer' : type}
                  onChange={handleTypeChange}
                  className="w-full *:flex-1 max-[400px]:*:px-1.5"
                  options={[
                    { id: 'expense', label: 'Pengeluaran' },
                    { id: 'income', label: 'Pemasukan' },
                    ...(editing ? [] : [{ id: 'transfer' as const, label: 'Transfer' }]),
                  ]}
                />
              )}

              {isTransfer && accounts.length < 2 ? (
                <div className="space-y-3 rounded-xl border-2 border-line-strong bg-sunken/60 p-5 text-center">
                  <p className="text-[15px] text-ink-2">
                    Transfer butuh dua akun, misalnya Cash dan BRI. Anda baru punya {accounts[0].name}.
                  </p>
                  <button type="button" onClick={onAddAccount} className={btnPrimary}>
                    Tambah akun
                  </button>
                </div>
              ) : (
              <>
              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-out-soft border-2 border-out/30 text-sm text-out"
                >
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="tx-amount"
                  className={labelClass}
                >
                  Nominal
                </label>
                <div className="flex items-baseline gap-2 rounded-xl border-2 border-line-strong bg-surface px-4 py-2 focus-within:border-brand-ink focus-within:ring-2 focus-within:ring-brand-ink/30">
                  <span className="text-xl font-bold text-ink-3">Rp</span>
                  <input
                    id="tx-amount"
                    type="text"
                    inputMode="numeric"
                    autoFocus={!editing}
                    value={amount ? Number(amount).toLocaleString('id-ID') : ''}
                    onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="0"
                    className="w-full min-w-0 bg-transparent font-display text-3xl font-semibold text-ink placeholder:text-ink-3/60 focus:outline-none"
                    required
                  />
                </div>
              </div>

              {isTransfer ? (
                <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[1fr_auto_1fr]">
                  <AccountSelect id="tf-from" label="Dari akun" value={from} onChange={(id) => handleRoute('from', id)} />
                  <IconButton
                    aria-label="Tukar asal dan tujuan"
                    title="Tukar asal dan tujuan"
                    onClick={() => handleRoute('from', to)}
                    className="justify-self-center border-2 border-line-strong text-ink sm:mb-0.5"
                  >
                    <ArrowDownUp className="h-4 w-4 sm:rotate-90" />
                  </IconButton>
                  <AccountSelect id="tf-to" label="Ke akun" value={to} onChange={(id) => handleRoute('to', id)} />
                </div>
              ) : (
              <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="tx-title"
                    className={labelClass}
                  >
                    Keterangan
                  </label>
                  <input
                    id="tx-title"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.titleMax}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Misal: Makan siang"
                    className={fieldClass}
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="tx-merchant"
                    className={labelClass}
                  >
                    Toko atau pihak
                  </label>
                  <input
                    id="tx-merchant"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.merchantMax}
                    value={merchant}
                    onChange={(e) => setMerchant(e.target.value)}
                    placeholder="Misal: Warteg Bahari"
                    className={fieldClass}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="tx-category"
                    className={labelClass}
                  >
                    Kategori
                  </label>
                  <select
                    id="tx-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as Category)}
                    className={fieldClass}
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="tx-method"
                    className={labelClass}
                  >
                    Metode pembayaran
                  </label>
                  <select
                    id="tx-method"
                    value={paymentMethod}
                    onChange={(e) => {
                      setPaymentMethod(e.target.value as PaymentMethod);
                      setMethodTouched(true);
                    }}
                    className={fieldClass}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <AccountSelect
                id="tx-account"
                label={type === 'income' ? 'Masuk ke akun' : 'Bayar dari akun'}
                value={accountId}
                onChange={handleAccountChange}
              />

              <PlaceFields value={place} onChange={setPlace} auto={!editing} />

              <PhotoField value={photo} onChange={setPhoto} transactionId={editing?.id} />
              </>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="tx-date"
                    className={labelClass}
                  >
                    Tanggal
                  </label>
                  <input
                    id="tx-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className={fieldClass}
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="tx-time"
                    className={labelClass}
                  >
                    Jam
                  </label>
                  <input
                    id="tx-time"
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className={fieldClass}
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="tx-notes"
                  className={labelClass}
                >
                  Catatan (opsional)
                </label>
                <textarea
                  id="tx-notes"
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.notesMax}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isTransfer ? 'Misal: Isi ulang OVO' : 'Misal: Pembagian patungan dengan teman...'}
                  className={`${fieldClass} resize-none`}
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={onClose}
                  className={btnQuiet}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={btnPrimary}
                >
                  {saving
                    ? 'Menyimpan...'
                    : past
                    ? 'Simpan perubahan'
                    : isTransfer
                    ? 'Simpan transfer'
                    : 'Simpan transaksi'}
                </button>
              </div>
              </>
              )}
            </form>
          </motion.div>
    </div>
  );
}
