'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { FALLBACK, categoryNameError, newCategoryId, nextColor, type CategoryInput } from '@/lib/categories';
import { digitsOnly, formatRupiah, groupDigits } from '@/lib/finance-utils';
import { BLUEPRINT_LIMITS, CATEGORY_IKONS, type Category, type CategoryIkon } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Ikon } from './Ikon';
import { ConfirmSheet, Sheet } from './Sheet';
import { useStore } from './StoreProvider';
import { IconButton, TintIcon, btnPrimary, btnQuiet, fieldClass, labelClass, linkButton } from './ui';

const IKON_LABEL: Record<CategoryIkon, string> = {
  makan: 'Burger', belanja: 'Keranjang', transport: 'Skuter', tagihan: 'Tagihan', sehat: 'Kotak obat',
  hiburan: 'Gim', didik: 'Buku', rumah: 'Rumah', kafe: 'Kopi', mie: 'Mangkuk mi', donat: 'Donat', baju: 'Baju',
  tas: 'Tas', gunting: 'Gunting', dumbel: 'Dumbel', hati: 'Hati', kado: 'Kado', botol: 'Botol bayi',
  paw: 'Jejak hewan', taman: 'Pohon', mobil: 'Mobil', bensin: 'Pompa bensin', kereta: 'Kereta', pesawat: 'Pesawat',
  hotel: 'Tempat tidur', ombak: 'Ombak', bioskop: 'Film', kamera: 'Kamera', ponsel: 'Ponsel', wifi: 'Internet',
  servis: 'Kunci pas', kampus: 'Topi wisuda', bank: 'Bank', kartu: 'Kartu', celeng: 'Celengan', permata: 'Permata',
  investasi: 'Grafik naik', gaji: 'Kantong uang', kalender: 'Kalender', lain: 'Kardus',
};

/** Form tambah atau ubah kategori sekaligus batasnya. Batas 0 berarti tanpa batas. */
export function CategorySheet({
  category,
  focus,
  limit,
  onSave,
  onClose,
}: {
  /** Kosong: menambah kategori baru */
  category?: Category;
  focus: 'name' | 'limit';
  limit: number;
  /** `input` null bila nama dan ikonnya tidak berubah */
  onSave: (id: Category, input: CategoryInput | null, limit: number) => Promise<void>;
  onClose: () => void;
}) {
  const { categories, wealth } = useStore();
  const [id] = useState(() => category ?? newCategoryId(wealth.categories));
  const before = category && { name: categories.name(category), ...categories.style(category) };
  const [name, setName] = useState(before?.name ?? '');
  const [icon, setIcon] = useState<CategoryIkon>(before?.icon ?? 'kafe');
  const [amount, setAmount] = useState(limit ? String(limit) : '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const limitRef = useRef<HTMLInputElement>(null);
  const fixed = category === FALLBACK;
  const title = !before ? 'Tambah kategori' : fixed ? `Batas ${before.name}` : `Ubah ${before.name}`;

  useEffect(() => {
    if (focus === 'limit') limitRef.current?.focus();
    // Di ponsel papan ketik menutupi pilihan ikon, jadi namanya hanya langsung diketik saat menambah
    else if (!category) nameRef.current?.focus();
  }, [focus, category]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = fixed ? null : categoryNameError(wealth.categories, name, id);
    setError(problem);
    if (problem) {
      nameRef.current?.focus();
      return;
    }
    const changed = before?.name !== name.trim() || before.icon !== icon;
    setSaving(true);
    try {
      await onSave(id, changed && !fixed ? { name: name.trim(), icon } : null, Number(amount || 0));
      onClose();
    } catch {
      setError('Belum tersimpan. Periksa koneksi internet, lalu coba lagi.');
      setSaving(false);
    }
  };

  return (
    <Sheet label={title} onClose={onClose} className="max-w-lg">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b-2 border-line bg-surface px-5 py-4 sm:px-6">
        <TintIcon color={before?.color ?? nextColor(wealth.categories)} icon={icon} />
        <h3 className="min-w-0 flex-1 truncate text-xl font-semibold text-ink">{title}</h3>
        <IconButton aria-label="Tutup form kategori" onClick={onClose} className="-mr-2">
          <X className="h-5 w-5" />
        </IconButton>
      </div>
      <form onSubmit={submit} noValidate>
        <div className="space-y-4 px-5 pt-5 pb-4 sm:px-6">
          {error && (
            <p role="alert" className="rounded-xl border-2 border-out/30 bg-out-soft px-3.5 py-2 text-sm text-out">
              {error}
            </p>
          )}
          <div className={cn('grid grid-cols-1 gap-4', !fixed && 'sm:grid-cols-2')}>
            {!fixed && (
              <div>
                <label htmlFor="category-name" className={labelClass}>
                  Nama kategori
                </label>
                <input
                  ref={nameRef}
                  id="category-name"
                  value={name}
                  maxLength={BLUEPRINT_LIMITS.categoryNameMax}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Misal: Kopi"
                  autoComplete="off"
                  className={fieldClass}
                />
              </div>
            )}
            <div>
              <label htmlFor="category-limit" className={labelClass}>
                Batas per bulan (Rp)
              </label>
              <input
                ref={limitRef}
                id="category-limit"
                type="text"
                inputMode="numeric"
                value={groupDigits(amount)}
                onChange={(e) => setAmount(digitsOnly(e.target.value))}
                placeholder="Tanpa batas"
                aria-describedby="category-limit-note"
                className={`${fieldClass} tabular-nums`}
              />
            </div>
          </div>
          <p id="category-limit-note" className="-mt-2 text-xs text-ink-3">
            {fixed
              ? 'Kosongkan bila tanpa batas. Nama dan ikon Lainnya tetap, karena menampung catatan tanpa kategori.'
              : 'Kosongkan batasnya bila tidak perlu dibatasi.'}
          </p>

          {!fixed && (
            <div>
              <p id="category-icon-label" className={labelClass}>
                Ikon
              </p>
              <div
                role="group"
                aria-labelledby="category-icon-label"
                className="grid grid-cols-6 gap-1.5 min-[420px]:grid-cols-8 sm:gap-2"
              >
                {CATEGORY_IKONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-label={IKON_LABEL[option]}
                    aria-pressed={icon === option}
                    title={IKON_LABEL[option]}
                    onClick={() => setIcon(option)}
                    className={cn(
                      'flex aspect-square min-h-11 w-full items-center justify-center rounded-xl border-2 p-1.5 transition-colors',
                      icon === option ? 'border-sage-edge bg-sage' : 'border-line hover:border-line-strong hover:bg-sunken'
                    )}
                  >
                    <Ikon name={option} className="h-full w-full max-w-9" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="sticky bottom-0 flex justify-end gap-3 border-t-2 border-line bg-surface px-5 py-3.5 sm:px-6">
          <button type="button" onClick={onClose} className={btnQuiet}>
            Batal
          </button>
          <button type="submit" disabled={saving} className={btnPrimary}>
            {saving ? 'Menyimpan...' : before ? 'Simpan perubahan' : 'Simpan kategori'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

/** Menghapus kategori tidak menghapus catatannya: pengguna memilih tempat pindahnya. */
export function RemoveCategorySheet({
  category,
  count,
  limit,
  onRemove,
  onRemoveLimit,
  onClose,
}: {
  category: Category;
  /** Jumlah catatan di kategori ini */
  count: number;
  limit: number;
  onRemove: (into: Category) => void;
  onRemoveLimit: () => void;
  onClose: () => void;
}) {
  const { categories } = useStore();
  const [into, setInto] = useState<Category>(FALLBACK);
  const name = categories.name(category);
  return (
    <ConfirmSheet
      title={`Hapus kategori ${name}?`}
      confirmLabel="Hapus kategori"
      onConfirm={() => onRemove(into)}
      onClose={onClose}
    >
      {count > 0 ? (
        <>
          <p>
            {count} catatan di kategori ini tidak ikut terhapus.
            {limit > 0 && ` Batasnya ${formatRupiah(limit)} per bulan ikut hilang.`}
          </p>
          <div>
            <label htmlFor="category-into" className={labelClass}>
              Pindahkan catatannya ke
            </label>
            <select
              id="category-into"
              value={into}
              onChange={(e) => setInto(e.target.value as Category)}
              className={fieldClass}
            >
              {categories.expense
                .filter((c) => c !== category)
                .map((c) => (
                  <option key={c} value={c}>
                    {categories.name(c)}
                  </option>
                ))}
            </select>
          </div>
        </>
      ) : (
        <p>
          Belum ada catatan di kategori ini.
          {limit > 0 && ` Batasnya ${formatRupiah(limit)} per bulan ikut hilang.`}
        </p>
      )}
      {limit > 0 && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onRemoveLimit();
          }}
          className={linkButton}
        >
          Hapus batasnya saja
        </button>
      )}
    </ConfirmSheet>
  );
}
