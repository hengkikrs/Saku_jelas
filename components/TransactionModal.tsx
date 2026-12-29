'use client';

import React, { useEffect, useState } from 'react';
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
import type { GeoPoint } from '@/lib/geo';
import { LocationField } from './LocationField';
import { IconButton, Segmented, btnPrimary, btnQuiet, fieldClass, labelClass } from './ui';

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
  const [point, setPoint] = useState<GeoPoint | null>(
    editing?.lat !== undefined && editing.lng !== undefined
      ? { lat: editing.lat, lng: editing.lng }
      : null
  );
  // Nama tempat dari peta hanya menggantikan isian otomatis, bukan yang diketik pengguna
  const [locationTyped, setLocationTyped] = useState(Boolean(editing?.location));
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
          lat: point?.lat,
          lng: point?.lng,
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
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
                {editing ? 'Ubah transaksi' : 'Catat transaksi'}
              </h2>
              <IconButton onClick={onClose} aria-label="Tutup form transaksi" className="-mr-2">
                <X className="w-5 h-5" />
              </IconButton>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <Segmented
                label="Jenis transaksi"
                value={type}
                onChange={handleTypeChange}
                className="w-full *:flex-1"
                options={[
                  { id: 'expense', label: 'Pengeluaran' },
                  { id: 'income', label: 'Pemasukan' },
                ]}
              />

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
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as PaymentMethod)
                    }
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

              <LocationField
                point={point}
                onPointChange={setPoint}
                auto={!editing}
                onPlace={(place) => {
                  if (locationTyped) return;
                  setLocation(place.label);
                  setDistrict(place.district);
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="tx-district"
                    className={labelClass}
                  >
                    Wilayah di peta
                  </label>
                  <select
                    id="tx-district"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value as District)}
                    className={fieldClass}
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
                    className={labelClass}
                  >
                    Detail lokasi
                  </label>
                  <input
                    id="tx-location"
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.locationMax}
                    value={location}
                    onChange={(e) => {
                      setLocation(e.target.value);
                      setLocationTyped(e.target.value.trim() !== '');
                    }}
                    onBlur={handleLocationBlur}
                    placeholder="Misal: Kemang Raya"
                    className={fieldClass}
                  />
                </div>
              </div>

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
                  placeholder="Misal: Pembagian patungan dengan teman..."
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
                    : editing
                    ? 'Simpan perubahan'
                    : 'Simpan transaksi'}
                </button>
              </div>
            </form>
          </motion.div>
    </div>
  );
}
