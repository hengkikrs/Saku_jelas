'use client';

import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCcw,
  ScanLine,
  Upload,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type ExpenseCategory,
  type OcrReceiptResult,
  type PaymentMethod,
  type TransactionItem,
} from '@/lib/types';
import { formatRupiah, getTodayDateStr } from '@/lib/finance-utils';
import { shrinkPhoto } from '@/lib/photos';
import { ACCOUNT_KINDS, MAIN_ACCOUNT } from '@/lib/accounts';
import { AccountSelect } from './AccountSelect';
import { Ikon } from './Ikon';
import { PlaceFields, placeFrom, placeToTx, type PlaceValue } from './PlaceFields';
import { useStore, type PhotoChange } from './StoreProvider';
import { Card, SectionHeading, btnPrimary, btnSecondary, fieldClass, labelClass, linkButton } from './ui';

interface OcrScannerViewProps {
  onSaveTransaction: (
    data: Omit<TransactionItem, 'id' | 'ownerId'>,
    photo?: PhotoChange
  ) => Promise<void>;
}

const SAMPLE_RECEIPTS = [
  {
    label: 'Struk kopi',
    subtitle: 'Kopi Nusantara Kemang',
    url: '/images/sample-struk-kopi.jpg',
    mimeType: 'image/jpeg' as const,
  },
  {
    label: 'Struk belanja',
    subtitle: 'Pasar Segar Menteng',
    url: '/images/sample-struk-belanja.jpg',
    mimeType: 'image/jpeg' as const,
  },
];

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(blob);
  });
}

export function OcrScannerView({
  onSaveTransaction,
}: OcrScannerViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrReceiptResult | null>(null);
  const [showRawText, setShowRawText] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Editable form state synced from OCR result
  const [merchant, setMerchant] = useState('');
  const [title, setTitle] = useState('');
  const [total, setTotal] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Makanan & Minuman');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('QRIS');
  const { accounts } = useStore().wealth;
  const [accountId, setAccountId] = useState(MAIN_ACCOUNT);
  const [place, setPlace] = useState<PlaceValue>(() => placeFrom());
  const [receipt, setReceipt] = useState<Blob | null>(null);
  const [keepPhoto, setKeepPhoto] = useState(true);
  const [date, setDate] = useState(getTodayDateStr());
  const [time, setTime] = useState('12:00');
  const [notes, setNotes] = useState('');

  const applyOcrData = (data: OcrReceiptResult) => {
    setOcrResult(data);
    setMerchant(data.merchant);
    setTitle(data.title);
    setTotal(String(data.total || ''));
    setCategory(data.category);
    setPaymentMethod(data.paymentMethod);
    // Tebakan awal: akun yang jenisnya cocok dengan metode bayar di struk
    setAccountId((accounts.find((a) => ACCOUNT_KINDS[a.kind].method === data.paymentMethod) ?? accounts[0]).id);
    // Alamat di struk lebih tepat daripada nama jalan dari GPS, jadi dianggap diketik
    const read = placeFrom({ location: data.location || data.address || '', district: data.district });
    setPlace({ ...read, regionTyped: read.region !== '' });
    setDate(data.date);
    setTime(data.time);
    setNotes(
      data.discount > 0
        ? `Termasuk diskon ${formatRupiah(data.discount)}`
        : data.tax > 0
        ? `Termasuk pajak ${formatRupiah(data.tax)}`
        : ''
    );
  };

  const runOcr = async (
    base64: string,
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
  ) => {
    setScanning(true);
    setScanError(null);
    setSaveNotice(null);
    setOcrResult(null);

    try {
      const res = await fetch('/api/ocr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });
      const payload = (await res.json()) as OcrReceiptResult & { error?: string };

      if (!res.ok) {
        setScanError(
          payload.error ||
            'Gagal membaca struk. Pastikan gambar jelas dan coba kembali.'
        );
        return;
      }

      applyOcrData(payload);
    } catch {
      setScanError(
        'Tidak dapat terhubung ke layanan pemindai struk. Periksa koneksi internet Anda.'
      );
    } finally {
      setScanning(false);
    }
  };

  const handleFile = async (file: File) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setScanError('Format file belum didukung. Gunakan foto JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setScanError('Ukuran foto terlalu besar. Maksimal 5 MB agar cepat diproses.');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl((old) => {
      if (old && old.startsWith('blob:')) URL.revokeObjectURL(old);
      return objectUrl;
    });

    try {
      setReceipt(await shrinkPhoto(file).catch(() => null));
      const base64 = await blobToBase64(file);
      await runOcr(base64, file.type as 'image/jpeg' | 'image/png' | 'image/webp');
    } catch {
      setScanError('Gagal memproses file foto. Silakan pilih gambar lain.');
    }
  };

  const handleSampleClick = async (url: string, mimeType: 'image/jpeg') => {
    setPreviewUrl((old) => {
      if (old && old.startsWith('blob:')) URL.revokeObjectURL(old);
      return url;
    });
    setScanError(null);
    setSaveNotice(null);

    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('Sample image unavailable');
      const blob = await res.blob();
      setReceipt(await shrinkPhoto(blob).catch(() => null));
      const base64 = await blobToBase64(blob);
      await runOcr(base64, mimeType);
    } catch {
      setScanError('Gagal memuat foto struk contoh. Silakan unggah foto dari perangkat Anda.');
    }
  };

  const handleReset = () => {
    setPreviewUrl((old) => {
      if (old && old.startsWith('blob:')) URL.revokeObjectURL(old);
      return null;
    });
    setReceipt(null);
    setOcrResult(null);
    setScanError(null);
    setSaveNotice(null);
    setShowRawText(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericTotal = Number(total.replace(/[^\d]/g, ''));
    if (!merchant.trim() || !title.trim() || !Number.isFinite(numericTotal) || numericTotal <= 0) {
      setScanError('Mohon pastikan nama toko, keterangan, dan nominal lebih dari Rp 0.');
      return;
    }

    const itemsSummary = ocrResult?.items?.length
      ? ocrResult.items
          .map((it) => `${it.qty}x ${it.name} (${formatRupiah(it.price).replace('Rp ', '')})`)
          .join(', ')
          .slice(0, BLUEPRINT_LIMITS.itemsSummaryMax)
      : '';

    setSaving(true);
    setScanError(null);
    try {
      await onSaveTransaction({
        type: 'expense',
        merchant: merchant.trim(),
        title: title.trim(),
        amount: numericTotal,
        category,
        paymentMethod,
        accountId: accountId === MAIN_ACCOUNT ? undefined : accountId,
        ...placeToTx(place),
        date,
        time,
        notes: notes.trim(),
        receiptSource: 'ocr',
        itemsSummary,
      }, keepPhoto ? receipt : null);
      setSaveNotice(
        `Transaksi "${merchant.trim()}" sebesar ${formatRupiah(numericTotal)} berhasil disimpan!`
      );
    } catch {
      setScanError('Gagal menyimpan transaksi hasil pindai. Coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Upload & Preview */}
        <Card className="lg:col-span-5 space-y-5">
          <SectionHeading
            title="Foto struk"
            description="Nama toko, tanggal, daftar belanja, dan total terisi otomatis."
          />

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = '';
            }}
          />

          {!previewUrl ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFile(file);
              }}
              className={`border-2 border-dashed rounded-2xl p-8 text-center transition-colors space-y-4 ${
                dragging
                  ? 'border-brand-ink bg-brand-soft'
                  : 'border-line-strong bg-sunken'
              }`}
            >
              <Ikon name="kamera" className="mx-auto h-24 w-24" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-ink">
                  Tarik foto struk ke sini
                </p>
                <p className="text-xs text-ink-3">
                  Mendukung JPG, PNG, atau WebP (maks. 5 MB)
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={btnPrimary}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Pilih foto
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className={btnSecondary}
                >
                  <Camera className="w-3.5 h-3.5" />
                  Ambil foto
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden border-2 border-line-strong bg-sunken-strong">
                {/* eslint-disable-next-line @next/next/no-img-element -- supports local blob: URLs from File/camera uploads */}
                <img
                  src={previewUrl}
                  alt="Pratinjau foto struk pembayaran"
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[420px] object-contain mx-auto"
                />
                {scanning && (
                  <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2.5 text-white p-4 text-center">
                    <Loader2 className="w-7 h-7 animate-spin" />
                    <p className="text-sm font-medium">Membaca teks dari struk...</p>
                    <p className="text-xs text-white/85">
                      Mendeteksi merchant, item, lokasi, dan total pembayaran
                    </p>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={scanning}
                  className={linkButton}
                >
                  Ganti foto
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={scanning}
                  className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-ink disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Ulangi
                </button>
              </div>
            </div>
          )}

          {/* Quick sample receipts */}
          <div className="pt-4 border-t border-line space-y-2.5">
            <p className="text-xs font-medium text-ink-2">
              Belum punya foto? Coba dengan contoh:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SAMPLE_RECEIPTS.map((sample) => (
                <button
                  key={sample.url}
                  type="button"
                  disabled={scanning}
                  onClick={() => void handleSampleClick(sample.url, sample.mimeType)}
                  className="flex items-center gap-3 rounded-xl border-2 border-line-strong p-2.5 text-left transition-colors hover:border-brand-ink disabled:opacity-50"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- gambar mini statis dari public/ */}
                  <img
                    src={sample.url}
                    alt=""
                    className="h-14 w-11 shrink-0 rounded object-cover object-top"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">{sample.label}</span>
                    <span className="mt-0.5 block text-xs text-ink-3">{sample.subtitle}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </Card>

        {/* Right: OCR Extracted Review Form */}
        <Card className="lg:col-span-7 space-y-5">
          <SectionHeading
            title="Hasil baca"
            description="Periksa angka dan lokasinya sebelum disimpan."
            action={
              ocrResult && (
                <span className="rounded-full bg-warn-soft px-3 py-1 text-sm font-bold text-warn">
                  Keyakinan: {ocrResult.confidence}
                </span>
              )
            }
          />

          {scanError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-out-soft border-2 border-out/30 text-sm text-out"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{scanError}</span>
            </div>
          )}

          {saveNotice && (
            <div
              role="status"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-in-soft border-2 border-in/30 text-sm text-in"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{saveNotice}</span>
            </div>
          )}

          {!ocrResult && !scanning ? (
            <div className="py-12 px-4 text-center border-2 border-dashed border-line-strong rounded-xl space-y-2">
              <p className="text-sm font-medium text-ink-2">
                Belum ada struk yang dibaca
              </p>
              <p className="text-xs text-ink-3 max-w-sm mx-auto">
                Pilih foto atau salah satu contoh. Isinya akan muncul di sini untuk Anda periksa.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="ocr-merchant"
                    className={labelClass}
                  >
                    Nama toko
                  </label>
                  <input
                    id="ocr-merchant"
                    type="text"
                    value={merchant}
                    onChange={(e) => setMerchant(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.merchantMax}
                    disabled={scanning}
                    required
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="ocr-total"
                    className={labelClass}
                  >
                    Total bayar (Rp)
                  </label>
                  <input
                    id="ocr-total"
                    type="text"
                    inputMode="numeric"
                    value={total}
                    onChange={(e) => setTotal(e.target.value.replace(/[^\d]/g, ''))}
                    disabled={scanning}
                    required
                    className={`${fieldClass} font-semibold tabular-nums`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="ocr-title"
                    className={labelClass}
                  >
                    Keterangan
                  </label>
                  <input
                    id="ocr-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.titleMax}
                    disabled={scanning}
                    required
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="ocr-category"
                    className={labelClass}
                  >
                    Kategori
                  </label>
                  <select
                    id="ocr-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    disabled={scanning}
                    className={fieldClass}
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="ocr-date"
                    className={labelClass}
                  >
                    Tanggal
                  </label>
                  <input
                    id="ocr-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    disabled={scanning}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="ocr-time"
                    className={labelClass}
                  >
                    Jam
                  </label>
                  <input
                    id="ocr-time"
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    disabled={scanning}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="ocr-method"
                    className={labelClass}
                  >
                    Metode bayar
                  </label>
                  <select
                    id="ocr-method"
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as PaymentMethod)
                    }
                    disabled={scanning}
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
                id="ocr-account"
                label="Bayar dari akun"
                value={accountId}
                onChange={setAccountId}
                disabled={scanning}
              />

              {ocrResult && (
                <PlaceFields
                  key={`${ocrResult.merchant}-${ocrResult.date}-${ocrResult.time}`}
                  value={place}
                  onChange={setPlace}
                  auto={!place.online}
                  disabled={scanning}
                />
              )}

              {receipt && (
                <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-line-strong bg-sunken/60 px-3.5 py-2.5 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={keepPhoto}
                    onChange={(e) => setKeepPhoto(e.target.checked)}
                    className="h-5 w-5 shrink-0 accent-(--brand)"
                  />
                  <Ikon name="foto" className="h-8 w-8" />
                  <span>
                    <span className="font-bold">Simpan foto struknya</span>
                    <span className="block text-xs text-ink-3">Tampil di daftar transaksi, tersimpan di perangkat ini.</span>
                  </span>
                </label>
              )}

              {/* Line items detected */}
              {ocrResult && ocrResult.items.length > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-medium text-ink-2 mb-2">
                    Daftar belanja ({ocrResult.items.length} barang)
                  </p>
                  <div className="border border-line rounded-xl overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-sunken text-ink-3">
                        <tr>
                          <th className="py-2 px-3 text-left font-medium">Item</th>
                          <th className="py-2 px-2 text-center font-medium">Qty</th>
                          <th className="py-2 px-3 text-right font-medium">Harga</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {ocrResult.items.map((item, idx) => (
                          <tr key={`${item.name}-${idx}`}>
                            <td className="py-2 px-3 text-ink">
                              {item.name}
                            </td>
                            <td className="py-2 px-2 text-center tabular-nums text-ink-2">
                              {item.qty}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-ink">
                              {formatRupiah(item.price)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="ocr-notes"
                  className={labelClass}
                >
                  Catatan (opsional)
                </label>
                <input
                  id="ocr-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.notesMax}
                  disabled={scanning}
                  className={fieldClass}
                />
              </div>

              {/* Raw OCR text toggle */}
              {ocrResult?.rawText && (
                <div>
                  <button
                    type="button"
                    aria-expanded={showRawText}
                    onClick={() => setShowRawText((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2 hover:text-ink"
                  >
                    {showRawText ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    {showRawText ? 'Sembunyikan teks asli' : 'Lihat teks asli struk'}
                  </button>
                  {showRawText && (
                    <pre className="mt-2 p-3 rounded-lg bg-sunken border border-line font-mono text-xs text-ink-2 whitespace-pre-wrap max-h-48 overflow-y-auto">
                      {ocrResult.rawText}
                    </pre>
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-line flex items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={saving || scanning}
                  className={btnPrimary}
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  {saving ? 'Menyimpan...' : 'Simpan transaksi'}
                </button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
