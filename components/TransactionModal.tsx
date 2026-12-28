'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  BLUEPRINT_LIMITS,
  DISTRICTS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  type Category,
  type District,
  type PaymentMethod,
  type TransactionItem,
  type TransactionType,
} from '@/lib/types';
import { getTodayDateStr, normalizeDistrict } from '@/lib/finance-utils';

interface TransactionModalProps {
  open: boolean;
  editing: TransactionItem | null;
  onClose: () => void;
  onSave: (
    data: Omit<TransactionItem, 'id' | 'ownerId'>,
    editingId?: string
  ) => Promise<void>;
}

export function TransactionModal({
  open,
  editing,
  onClose,
  onSave,
}: TransactionModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <TransactionModalInner
          key={editing?.id ?? 'new-transaction'}
          editing={editing}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </AnimatePresence>
  );
}

function TransactionModalInner({
  editing,
  onClose,
  onSave,
}: Omit<TransactionModalProps, 'open'>) {
  const now = new Date();
  const [type, setType] = useState<TransactionType>(editing?.type ?? 'expense');
  const [title, setTitle] = useState(editing?.title ?? '');
  const [merchant, setMerchant] = useState(editing?.merchant ?? '');
  const [amount, setAmount] = useState(editing ? String(editing.amount) : '');
  const [category, setCategory] = useState<Category>(
    editing?.category ?? 'Makanan & Minuman'
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    editing?.paymentMethod ?? 'QRIS'
  );
  const [location, setLocation] = useState(editing?.location ?? '');
  const [district, setDistrict] = useState<District>(
    editing?.district ?? 'Jakarta Selatan'
  );
  const [date, setDate] = useState(editing?.date ?? getTodayDateStr(now));
  const [time, setTime] = useState(
    editing?.time ??
      `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  );
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const handleTypeChange = (next: TransactionType) => {
    setType(next);
    const allowed: readonly string[] =
      next === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!allowed.includes(category)) {
      setCategory(next === 'income' ? 'Gaji & Usaha' : 'Makanan & Minuman');
    }
  };

  const handleLocationBlur = () => {
    if (!location.trim()) return;
    const guessed = normalizeDistrict(location);
    if (guessed !== 'Lainnya') setDistrict(guessed);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount.replace(/[^\d]/g, ''));
    if (!title.trim()) {
      setError('Mohon isi nama atau keterangan singkat transaksi.');
      return;
    }
    if (!merchant.trim()) {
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
          location: location.trim(),
          district,
          date,
          time,
          notes: notes.trim(),
          receiptSource: editing?.receiptSource ?? 'manual',
          itemsSummary: editing?.itemsSummary ?? '',
        },
        editing?.id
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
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
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white dark:bg-[#111923] z-10">
              <h2
                id="tx-modal-title"
                className="text-lg font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100"
              >
                {editing ? 'Ubah Transaksi' : 'Catat Transaksi Baru'}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup form transaksi"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {/* Type Segmented Control */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleTypeChange('expense')}
                  className={`py-2 text-sm font-medium rounded-lg transition-colors ${
                    type === 'expense'
                      ? 'bg-white dark:bg-[#111923] text-rose-700 dark:text-rose-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Pengeluaran
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('income')}
                  className={`py-2 text-sm font-medium rounded-lg transition-colors ${
                    type === 'income'
                      ? 'bg-white dark:bg-[#111923] text-teal-700 dark:text-teal-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  Pemasukan
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300"
                >
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="tx-amount"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Nominal (Rupiah)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono text-slate-500">
                    Rp
                  </span>
                  <input
                    id="tx-amount"
                    type="text"
                    inputMode="numeric"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder="Contoh: 85000"
                    className="w-full pl-11 pr-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="tx-title"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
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
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="tx-merchant"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Toko / Pihak
                  </label>
                  <input
                    id="tx-merchant"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.merchantMax}
                    value={merchant}
                    onChange={(e) => setMerchant(e.target.value)}
                    placeholder="Misal: Warteg Bahari"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="tx-category"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Kategori
                  </label>
                  <select
                    id="tx-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as Category)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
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
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Metode Pembayaran
                  </label>
                  <select
                    id="tx-method"
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as PaymentMethod)
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="tx-district"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Wilayah (untuk Peta)
                  </label>
                  <select
                    id="tx-district"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value as District)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  >
                    {DISTRICTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="tx-location"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Detail Lokasi / Cabang
                  </label>
                  <input
                    id="tx-location"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.locationMax}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    onBlur={handleLocationBlur}
                    placeholder="Misal: Kemang Raya"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="tx-date"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Tanggal
                  </label>
                  <input
                    id="tx-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="tx-time"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Jam
                  </label>
                  <input
                    id="tx-time"
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="tx-notes"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Catatan Tambahan (Opsional)
                </label>
                <textarea
                  id="tx-notes"
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.notesMax}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Misal: Pembagian patungan dengan teman..."
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E] resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-medium transition-colors"
                >
                  {saving
                    ? 'Menyimpan...'
                    : editing
                    ? 'Simpan Perubahan'
                    : 'Simpan Transaksi'}
                </button>
              </div>
            </form>
          </motion.div>
    </div>
  );
}
