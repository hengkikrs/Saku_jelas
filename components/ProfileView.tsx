'use client';

import React, { useRef, useState } from 'react';
import { Check, Download, FileSpreadsheet, LogOut, Moon, Pencil, RotateCcw, Sun, Trash2, Upload, X } from 'lucide-react';
import type { Backup } from '@/lib/backup';
import { categoryBook } from '@/lib/categories';
import { isOwnCategory } from '@/lib/clean';
import { buildTransactionsCsv, formatDateId, getTodayDateStr } from '@/lib/finance-utils';
import { BLUEPRINT_LIMITS } from '@/lib/types';
import { downloadText } from '@/lib/utils';
import { useFirebaseAuth } from './FirebaseProvider';
import { GoogleButton } from './GoogleButton';
import { Ikon, TitleIkon } from './Ikon';
import { ConfirmSheet, Sheet } from './Sheet';
import { useStore } from './StoreProvider';
import { Card, IconButton, Pill, SectionHeading, btnDanger, btnPrimary, btnQuiet, btnSecondary, fieldClass, labelClass } from './ui';

/** Jenis data di berkas cadangan beserta jumlahnya, untuk diperiksa sebelum dipulihkan. */
function contents(backup: Backup): string[] {
  const { transactions, budgets, goals, wealth, photos } = backup;
  return [
    [transactions.length, 'transaksi'],
    [wealth.accounts.length, 'akun'],
    [wealth.transfers.length, 'transfer'],
    [categoryBook(wealth.categories).expense.filter(isOwnCategory).length, 'kategori buatan sendiri'],
    [budgets.length, 'batas anggaran'],
    [goals.length, 'kantong tabungan'],
    [wealth.items.length, 'aset dan utang'],
    [Object.keys(photos).length, 'foto'],
  ]
    .filter(([count]) => Number(count) > 0)
    .map(([count, label]) => `${count} ${label}`);
}

/** Cadangan mencatat waktu UTC; tanggal yang tampil mengikuti jam perangkat. */
function dayOf(exportedAt: string): string | null {
  const at = new Date(exportedAt);
  return /^\d{4}-\d{2}-\d{2}/.test(exportedAt) && !Number.isNaN(at.getTime()) ? getTodayDateStr(at) : null;
}

export function ProfileView({
  darkMode,
  onToggleTheme,
  onChangeCapy,
  onNotify,
  resetOpen,
  onResetOpen,
}: {
  darkMode: boolean;
  onToggleTheme: () => void;
  onChangeCapy: () => void;
  onNotify: (message: string) => void;
  resetOpen: boolean;
  onResetOpen: (open: boolean) => void;
}) {
  const { user } = useFirebaseAuth();
  const {
    mode,
    demo,
    profile,
    saveUsername,
    transactions,
    budgets,
    goals,
    wealth,
    categories,
    wealthSynced,
    pending,
    leaveAccount,
    exportBackup,
    readBackupFile,
    importBackup,
    resetData,
    deviceCount,
    copyDeviceData,
  } = useStore();
  const cloud = mode === 'cloud';
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [leaving, setLeaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const exportDate = backup && dayOf(backup.exportedAt);

  /** Satu pekerjaan dalam satu waktu; kegagalannya ditulis di halaman, bukan hilang diam-diam. */
  const run = async (job: () => Promise<unknown>, done: string, failed: string) => {
    setBusy(true);
    setError(null);
    try {
      await job();
      onNotify(done);
    } catch {
      setError(failed);
    } finally {
      setBusy(false);
    }
  };

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      setBackup(readBackupFile(await file.text()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Berkasnya tidak bisa dibaca.');
    }
  };

  const restore = (how: 'merge' | 'replace') => {
    if (!backup) return;
    setBackup(null);
    void run(
      () => importBackup(backup, how),
      how === 'merge' ? 'Isi cadangan sudah ditambahkan.' : 'Catatan sudah diganti dengan isi cadangan.',
      'Sebagian data belum terpulihkan. Periksa koneksi internet, lalu impor lagi berkas yang sama.'
    );
  };

  const reset = (to: 'empty' | 'demo') => {
    onResetOpen(false);
    void run(
      () => resetData(to),
      to === 'empty' ? 'Semua catatan sudah dihapus.' : 'Data contoh sudah dimuat.',
      'Data belum terhapus seluruhnya. Periksa koneksi internet, lalu coba lagi.'
    );
  };

  const rows: [string, React.ReactNode][] = [
    ['Email', user?.email ?? 'Belum terhubung'],
    [
      'Status akun',
      cloud ? (
        <Pill key="status" tone={user?.emailVerified ? 'in' : 'warn'} className="text-sm">
          {user?.emailVerified ? 'Aktif, masuk dengan Google' : 'Email belum terverifikasi'}
        </Pill>
      ) : (
        <Pill key="status" tone="plain" className="text-sm">Tanpa akun Google</Pill>
      ),
    ],
    [cloud ? 'Tanggal bergabung' : 'Mulai memakai', profile.joinedAt ? formatDateId(profile.joinedAt, 'long') : '-'],
    [
      'Tempat data',
      cloud
        ? wealthSynced
          ? 'Akun Google, foto di perangkat ini'
          : 'Akun Google. Daftar akun, transfer, aset, dan foto di perangkat ini'
        : 'Hanya di perangkat ini',
    ],
  ];

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
      {error && (
        <p role="alert" className="rounded-xl border-2 border-out/30 bg-out-soft px-4 py-3 text-sm text-out lg:col-span-2">
          {error}
        </p>
      )}

      <Card className="space-y-5">
        <div className="flex items-center gap-4">
          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-2 border-cta-edge bg-cta">
            <Ikon name="kepala" className="h-16 w-16" />
          </span>
          {draft === null ? (
            <div className="flex min-w-0 flex-1 items-center gap-1">
              <div className="min-w-0">
                <p className="text-sm text-ink-3">Username</p>
                <h2 className="truncate text-2xl font-semibold text-ink">{profile.username || 'Belum diisi'}</h2>
              </div>
              <IconButton aria-label="Ubah username" onClick={() => setDraft(profile.username)}>
                <Pencil className="h-4 w-4" />
              </IconButton>
            </div>
          ) : (
            <form
              className="min-w-0 flex-1"
              onSubmit={(e) => {
                e.preventDefault();
                const name = draft.trim();
                setDraft(null);
                if (name && name !== profile.username) {
                  void run(() => saveUsername(name), 'Username tersimpan.', 'Username belum tersimpan. Coba lagi.');
                }
              }}
            >
              <label htmlFor="username" className={labelClass}>
                Username
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="username"
                  value={draft}
                  autoFocus
                  maxLength={BLUEPRINT_LIMITS.usernameMax}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Nama panggilan Anda"
                  className={`${fieldClass} min-w-0`}
                />
                <IconButton type="submit" aria-label="Simpan username" className="border-2 border-cta-edge bg-cta text-on-tint">
                  <Check className="h-4 w-4" />
                </IconButton>
                <IconButton aria-label="Batal mengubah username" onClick={() => setDraft(null)}>
                  <X className="h-4 w-4" />
                </IconButton>
              </div>
            </form>
          )}
        </div>

        <dl className="divide-y divide-line border-y border-line text-[15px]">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-6 py-2.5">
              <dt className="shrink-0 text-ink-3">{label}</dt>
              <dd className="min-w-0 text-right font-medium wrap-anywhere text-ink">{value}</dd>
            </div>
          ))}
        </dl>

        {cloud ? (
          <button type="button" onClick={() => setLeaving(true)} className={btnSecondary}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Keluar dari akun
          </button>
        ) : (
          <div className="space-y-2.5">
            <GoogleButton className="w-full">Masuk dengan Google</GoogleButton>
            <p className="text-sm text-ink-3">
              Dengan akun Google, catatan Anda bisa dibuka dari perangkat lain dan tidak hilang saat ganti ponsel.
            </p>
          </div>
        )}
        {cloud && deviceCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sunken p-4">
            <p className="min-w-0 flex-1 basis-52 text-[15px] text-ink-2">
              Ada {deviceCount} catatan di perangkat ini yang belum masuk ke akun Anda.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(copyDeviceData, 'Catatan perangkat sudah disalin ke akun.', 'Catatan belum tersalin semua. Coba lagi.')
              }
              className={btnSecondary}
            >
              Salin ke akun saya
            </button>
          </div>
        )}
      </Card>

      <div className="space-y-6">
        <Card className="space-y-4">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            aria-label="Pilih berkas cadangan"
            className="hidden"
            onChange={(e) => {
              void pickFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <SectionHeading
            title={<>Ekspor dan impor<TitleIkon name="lain" /></>}
            description="Cadangan berisi transaksi, akun, transfer, anggaran, kantong, aset, utang, dan foto."
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(
                  async () => downloadText('cuanchill-cadangan', 'json', await exportBackup()),
                  'Cadangan sudah diunduh.',
                  'Cadangan gagal dibuat. Coba lagi.'
                )
              }
              className={btnPrimary}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Ekspor cadangan
            </button>
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={btnSecondary}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              Impor cadangan
            </button>
            <button
              type="button"
              onClick={() =>
                downloadText('cuanchill-transaksi', 'csv', buildTransactionsCsv(transactions, { ...wealth, goals }, wealth.transfers, categories.name))
              }
              className={`${btnQuiet} sm:col-span-2`}
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              Unduh transaksi untuk Excel (CSV)
            </button>
          </div>
        </Card>

        <Card className="space-y-1">
          <SectionHeading title="Tampilan" className="mb-2" />
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-2.5 text-left text-[15px] text-ink hover:bg-sunken"
          >
            {darkMode ? 'Mode terang' : 'Mode gelap'}
            {darkMode ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={onChangeCapy}
            className="flex w-full items-center justify-between gap-3 rounded-xl px-2 py-1.5 text-left text-[15px] text-ink hover:bg-sunken"
          >
            Ganti kapibara
            <Ikon name="kepala" className="h-8 w-8" />
          </button>
        </Card>

        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1 basis-56">
            <h2 className="text-xl font-semibold text-ink">Reset data</h2>
            <p className="mt-0.5 text-sm text-ink-3">
              {transactions.length} transaksi, {wealth.accounts.length} akun, {budgets.length} batas anggaran, dan{' '}
              {goals.length} kantong tabungan.
            </p>
          </div>
          <button type="button" disabled={busy} onClick={() => onResetOpen(true)} className={btnDanger}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Reset data
          </button>
        </Card>
      </div>

      {resetOpen && (
        <Sheet label="Reset data" onClose={() => onResetOpen(false)} className="space-y-4 p-6">
          <h3 className="text-xl font-semibold text-ink">Reset data?</h3>
          <p className="text-[15px] leading-relaxed text-ink-2">
            Semua transaksi, kategori buatan Anda, akun, transfer, anggaran, kantong, aset, utang, dan foto {cloud ? 'di akun ini' : 'di perangkat ini'}{' '}
            akan dihapus dan tidak bisa dikembalikan. Ekspor cadangan dulu kalau Anda masih membutuhkannya.
            {demo && ' Data contoh juga ikut hilang.'}
          </p>
          <div className="grid gap-2.5">
            <button type="button" onClick={() => reset('empty')} className={btnDanger}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Hapus semua, mulai dari nol
            </button>
            <button type="button" onClick={() => reset('demo')} className={btnSecondary}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Ganti dengan data contoh
            </button>
            <button type="button" onClick={() => onResetOpen(false)} className={btnQuiet}>
              Batal
            </button>
          </div>
        </Sheet>
      )}

      {backup && (
        <Sheet label="Impor cadangan" onClose={() => setBackup(null)} className="space-y-4 p-6">
          <h3 className="text-xl font-semibold text-ink">Impor cadangan ini?</h3>
          <div className="space-y-2 rounded-xl bg-sunken p-4 text-[15px] text-ink-2">
            <p className="font-semibold text-ink">
              {exportDate ? `Dibuat ${formatDateId(exportDate, 'long')}` : 'Cadangan CuanChill'}
              {backup.username && ` oleh ${backup.username}`}
            </p>
            <p>{contents(backup).join(', ')}.</p>
          </div>
          <div className="grid gap-2.5">
            <button type="button" onClick={() => restore('merge')} className={btnPrimary}>
              Tambahkan ke catatan sekarang
            </button>
            <button type="button" onClick={() => restore('replace')} className={btnDanger}>
              Ganti semua catatan sekarang
            </button>
            <button type="button" onClick={() => setBackup(null)} className={btnQuiet}>
              Batal
            </button>
          </div>
          <p className="text-sm text-ink-3">Catatan yang sama tidak akan menjadi ganda saat ditambahkan.</p>
        </Sheet>
      )}

      {leaving && (
        <ConfirmSheet
          title="Keluar dari akun?"
          confirmLabel="Keluar"
          onConfirm={() => void leaveAccount()}
          onClose={() => setLeaving(false)}
        >
          <p>Catatan Anda tetap tersimpan di akun Google. Masuk lagi untuk membukanya.</p>
          {pending > 0 && (
            <p>
              {pending} perubahan belum sampai ke akun Google. Bila sekarang tidak ada internet, perubahan itu disimpan di
              perangkat ini dan dikirim saat Anda masuk lagi di sini.
            </p>
          )}
        </ConfirmSheet>
      )}
    </div>
  );
}
