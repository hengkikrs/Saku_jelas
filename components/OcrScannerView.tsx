'use client';

import React, { useEffect, useRef, useState } from 'react';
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
import {
  readReceipt,
  rememberReader,
  savedReader,
  type ReadProgress,
  type Reader,
  type ReceiptRead,
} from '@/lib/receipt-read';
import { ScanError, stopScanner, warmScanner } from '@/lib/receipt-scan';
import { ACCOUNT_KINDS, MAIN_ACCOUNT } from '@/lib/accounts';
import { AccountSelect } from './AccountSelect';
import { Ikon } from './Ikon';
import { PlaceFields, placeFrom, placeToTx, type PlaceValue } from './PlaceFields';
import { useStore, type PhotoChange } from './StoreProvider';
import { Card, Pill, SectionHeading, Segmented, btnPrimary, btnSecondary, fieldClass, labelClass, linkButton } from './ui';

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
  },
  {
    label: 'Struk belanja',
    subtitle: 'Pasar Segar Menteng',
    url: '/images/sample-struk-belanja.jpg',
  },
];

const FIELD_NAMES = { total: 'total bayar', merchant: 'nama toko', date: 'tanggal' };

/** Apa yang perlu dilihat pengguna sebelum menyimpan; null bila semuanya terbaca jelas. */
function reviewHint({ missing, confidence, total }: OcrReceiptResult): string | null {
  const notes: string[] = [];
  if (missing.length) {
    const names = missing.map((m) => FIELD_NAMES[m]);
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} dan ${names.at(-1)}` : names[0];
    notes.push(`${list[0].toUpperCase()}${list.slice(1)} belum terbaca, jadi isi sendiri.`);
  }
  if (total && confidence !== 'tinggi') notes.push('Total kurang jelas di foto. Cocokkan dengan struknya.');
  return notes.join(' ') || null;
}

export function OcrScannerView({
  onSaveTransaction,
}: OcrScannerViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const resultRef = useRef<HTMLElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [reader, setReader] = useState<Reader>(savedReader);
  const [read, setRead] = useState<Omit<ReceiptRead, 'result'> | null>(null);
  const [progress, setProgress] = useState<ReadProgress | null>(null);
  const scanning = progress !== null;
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

  const request = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      request.current?.abort();
      stopScanner();
    },
    []
  );

  // Di HP hasilnya berada di bawah foto, jadi bawa pengguna ke sana
  useEffect(() => {
    const card = resultRef.current;
    if (ocrResult && card && card.getBoundingClientRect().top > window.innerHeight * 0.6) {
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [ocrResult]);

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

  const scan = async (photo: Blob) => {
    const controller = new AbortController();
    request.current = controller;
    setProgress({ message: 'Menyiapkan foto...', ratio: null });
    setScanError(null);
    setSaveNotice(null);
    setOcrResult(null);
    try {
      setReceipt(await shrinkPhoto(photo).catch(() => null));
      const { result, ...by } = await readReceipt(photo, reader, setProgress, controller.signal);
      setRead(by);
      applyOcrData(result);
    } catch (err) {
      if (controller.signal.aborted) return;
      setScanError(
        err instanceof ScanError ? err.message : 'Foto ini gagal dibaca. Coba lagi, atau catat manual lewat tombol Catat.'
      );
    } finally {
      setProgress(null);
    }
  };

  const showPreview = (url: string) =>
    setPreviewUrl((old) => {
      if (old && old.startsWith('blob:')) URL.revokeObjectURL(old);
      return url;
    });

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setScanError('File ini bukan foto. Gunakan gambar JPG, PNG, atau WebP.');
      return;
    }
    showPreview(URL.createObjectURL(file));
    void scan(file);
  };

  const handleSampleClick = async (url: string) => {
    showPreview(url);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      await scan(await res.blob());
    } catch {
      setScanError('Gagal memuat foto struk contoh. Silakan pilih foto dari perangkat Anda.');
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

  const hint = ocrResult && reviewHint(ocrResult);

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
              if (file) handleFile(file);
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
              if (file) handleFile(file);
              e.target.value = '';
            }}
          />

          <Segmented
            label="Pembaca struk"
            value={reader}
            onChange={(next) => {
              setReader(next);
              rememberReader(next);
            }}
            className="w-full *:flex-1"
            options={[
              { id: 'ai', label: 'Dibaca AI' },
              { id: 'device', label: 'Di perangkat ini' },
            ]}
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
                if (file) handleFile(file);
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
                  {reader === 'ai'
                    ? 'Foto dikirim ke AI Gemma di Cloudflare, atau lewat OpenRouter bila Cloudflare tidak bisa. Kalau keduanya gagal, struk dibaca di perangkat ini.'
                    : 'Foto dibaca di perangkat ini dan tidak dikirim ke mana pun.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (reader === 'device') warmScanner();
                    fileInputRef.current?.click();
                  }}
                  className={btnPrimary}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Pilih foto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (reader === 'device') warmScanner();
                    cameraInputRef.current?.click();
                  }}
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
                {progress && (
                  <div
                    role="status"
                    className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/65 p-4 text-center text-white"
                  >
                    {progress.ratio === null && <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />}
                    <p className="text-sm font-bold text-balance">{progress.message}</p>
                    {progress.ratio !== null && (
                      <div
                        role="progressbar"
                        aria-label="Kemajuan membaca struk"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(progress.ratio * 100)}
                        className="h-3 w-48 max-w-full overflow-hidden rounded-full border-2 border-white/80"
                      >
                        <div
                          className="h-full bg-white transition-[width] duration-300"
                          style={{ width: `${Math.max(4, progress.ratio * 100)}%` }}
                        />
                      </div>
                    )}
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
                  onClick={() => void handleSampleClick(sample.url)}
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
        <Card ref={resultRef} className="scroll-mt-20 space-y-5 lg:col-span-7">
          <SectionHeading
            title="Hasil baca"
            description="Periksa angka dan lokasinya sebelum disimpan."
            action={
              ocrResult && (
                <span className="flex flex-wrap gap-2 text-sm">
                  {read?.reader === 'ai' && <Pill tone="plain">Dibaca AI</Pill>}
                  <Pill tone="warn">Keyakinan: {ocrResult.confidence}</Pill>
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

          {ocrResult && read?.note && !saveNotice && <p className="text-sm text-ink-3">{read.note}</p>}

          {hint && !saveNotice && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border-2 border-warn/30 bg-warn-soft p-3.5 text-sm text-warn"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{hint}</span>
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
