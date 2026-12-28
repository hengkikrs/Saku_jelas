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
  DISTRICTS,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type District,
  type ExpenseCategory,
  type OcrReceiptResult,
  type PaymentMethod,
  type TransactionItem,
} from '@/lib/types';
import { formatRupiah, getTodayDateStr } from '@/lib/finance-utils';

interface OcrScannerViewProps {
  onSaveTransaction: (
    data: Omit<TransactionItem, 'id' | 'ownerId'>
  ) => Promise<void>;
  onSavedSuccess: () => void;
}

const SAMPLE_RECEIPTS = [
  {
    label: 'Coba Struk Kopi',
    subtitle: 'Kopi Nusantara Kemang',
    url: '/images/sample-struk-kopi.jpg',
    mimeType: 'image/jpeg' as const,
  },
  {
    label: 'Coba Struk Belanja',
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
  onSavedSuccess,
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
  const [location, setLocation] = useState('');
  const [district, setDistrict] = useState<District>('Jakarta Selatan');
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
    setLocation(data.location || data.address || '');
    setDistrict(data.district);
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
        location: location.trim(),
        district,
        date,
        time,
        notes: notes.trim(),
        receiptSource: 'ocr',
        itemsSummary,
      });
      setSaveNotice(
        `Transaksi "${merchant.trim()}" sebesar ${formatRupiah(numericTotal)} berhasil disimpan!`
      );
      onSavedSuccess();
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
        <section className="lg:col-span-5 bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
              Unggah Foto Struk
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Sistem akan mendeteksi nama toko, lokasi, tanggal, jam, daftar belanja, dan total bayar secara otomatis agar Anda tidak perlu mengetik manual.
            </p>
          </div>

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
                  ? 'border-[#0F766E] bg-teal-50/50 dark:bg-teal-950/30'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-[#0D141C]'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-400 flex items-center justify-center mx-auto">
                <ScanLine className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Tarik foto struk ke sini
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Mendukung JPG, PNG, atau WebP (maks. 5 MB)
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-medium transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Pilih Foto Struk
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 text-xs font-medium transition-colors"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Ambil Foto
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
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
                    <p className="text-xs text-slate-200">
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
                  className="text-xs font-medium text-[#0F766E] dark:text-teal-400 hover:underline disabled:opacity-50"
                >
                  Ganti Foto Lain
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={scanning}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Ulangi
                </button>
              </div>
            </div>
          )}

          {/* Quick sample receipts */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Belum ada foto struk? Uji langsung dengan contoh struk:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SAMPLE_RECEIPTS.map((sample) => (
                <button
                  key={sample.url}
                  type="button"
                  disabled={scanning}
                  onClick={() => void handleSampleClick(sample.url, sample.mimeType)}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-[#0F766E] dark:hover:border-teal-500 text-left transition-colors disabled:opacity-50"
                >
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {sample.label}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {sample.subtitle}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: OCR Extracted Review Form */}
        <section className="lg:col-span-7 bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100">
                Hasil Deteksi Struk
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Periksa kembali angka dan lokasi sebelum disimpan ke catatan keuangan Anda.
              </p>
            </div>
            {ocrResult && (
              <span className="text-xs font-medium text-teal-700 dark:text-teal-400 shrink-0">
                Akurasi: {ocrResult.confidence}
              </span>
            )}
          </div>

          {scanError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{scanError}</span>
            </div>
          )}

          {saveNotice && (
            <div
              role="status"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-900 text-sm text-teal-800 dark:text-teal-200"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{saveNotice}</span>
            </div>
          )}

          {!ocrResult && !scanning ? (
            <div className="py-12 px-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Menunggu foto struk untuk dipindai
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Pilih foto struk belanja Anda di sebelah kiri atau klik salah satu contoh struk untuk melihat ekstraksi otomatis.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="ocr-merchant"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Nama Toko / Merchant
                  </label>
                  <input
                    id="ocr-merchant"
                    type="text"
                    value={merchant}
                    onChange={(e) => setMerchant(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.merchantMax}
                    disabled={scanning}
                    required
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="ocr-total"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Total Pembayaran (Rp)
                  </label>
                  <input
                    id="ocr-total"
                    type="text"
                    inputMode="numeric"
                    value={total}
                    onChange={(e) => setTotal(e.target.value.replace(/[^\d]/g, ''))}
                    disabled={scanning}
                    required
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="ocr-title"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Ringkasan Transaksi
                  </label>
                  <input
                    id="ocr-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.titleMax}
                    disabled={scanning}
                    required
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="ocr-category"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Kategori Otomatis
                  </label>
                  <select
                    id="ocr-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    disabled={scanning}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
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
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Tanggal
                  </label>
                  <input
                    id="ocr-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    disabled={scanning}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="ocr-time"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Jam
                  </label>
                  <input
                    id="ocr-time"
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    disabled={scanning}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="ocr-method"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Metode Bayar
                  </label>
                  <select
                    id="ocr-method"
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as PaymentMethod)
                    }
                    disabled={scanning}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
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
                    htmlFor="ocr-district"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Wilayah Peta Pengeluaran
                  </label>
                  <select
                    id="ocr-district"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value as District)}
                    disabled={scanning}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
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
                    htmlFor="ocr-location"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Alamat / Lokasi Terdeteksi
                  </label>
                  <input
                    id="ocr-location"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    maxLength={BLUEPRINT_LIMITS.locationMax}
                    disabled={scanning}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                  />
                </div>
              </div>

              {/* Line items detected */}
              {ocrResult && ocrResult.items.length > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                    Daftar Item Terdeteksi ({ocrResult.items.length} item)
                  </p>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-2 px-3 text-left font-medium">Item</th>
                          <th className="py-2 px-2 text-center font-medium">Qty</th>
                          <th className="py-2 px-3 text-right font-medium">Harga</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {ocrResult.items.map((item, idx) => (
                          <tr key={`${item.name}-${idx}`}>
                            <td className="py-2 px-3 text-slate-800 dark:text-slate-200">
                              {item.name}
                            </td>
                            <td className="py-2 px-2 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {item.qty}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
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
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Catatan (Opsional)
                </label>
                <input
                  id="ocr-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.notesMax}
                  disabled={scanning}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              {/* Raw OCR text toggle */}
              {ocrResult?.rawText && (
                <div>
                  <button
                    type="button"
                    aria-expanded={showRawText}
                    onClick={() => setShowRawText((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    {showRawText ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                    {showRawText ? 'Sembunyikan Teks Mentah OCR' : 'Lihat Teks Mentah OCR'}
                  </button>
                  {showRawText && (
                    <pre className="mt-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-48 overflow-y-auto">
                      {ocrResult.rawText}
                    </pre>
                  )}
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={saving || scanning}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-medium transition-colors"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  {saving ? 'Menyimpan...' : 'Simpan ke Catatan Keuangan'}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
