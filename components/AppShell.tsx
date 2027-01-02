'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Menu, Moon, Plus, Sun, X } from 'lucide-react';
import { useFirebaseAuth } from './FirebaseProvider';
import { useStore, type GoalInput, type PhotoChange, type TransferInput } from './StoreProvider';
import { OverviewView } from './OverviewView';
import { TransactionsView } from './TransactionsView';
import { HeatmapView } from './HeatmapView';
import { OcrScannerView } from './OcrScannerView';
import { BudgetsView } from './BudgetsView';
import type { FirstFill } from './Pockets';
import { ReportsView, type ReportSection } from './ReportsView';
import { AccountsView } from './AccountsView';
import { ProfileView } from './ProfileView';
import { GoogleButton } from './GoogleButton';
import { CapyDialog } from './CapyDialog';
import { Ikon, type IkonName } from './Ikon';
import { AccountSheet } from './AccountSheet';
import { RemovalSheet, askRemoval } from './Sheet';
import { PeriodPicker } from './PeriodPicker';
import { ShortageSheet, type ShortageAnswer } from './ShortageSheet';
import { SuccessDialog, type SavedRecord } from './SuccessDialog';
import { TransactionModal, type TransferDraft } from './TransactionModal';
import { DaySheet, TransactionDetail } from './TransactionSheets';
import { Doodles, LogoMark, Mascot, type MascotPose } from './Mascot';
import { IconButton, btnPrimary, linkButton } from './ui';
import { useBackClose } from './use-back-close';
import { useCapyChoice } from '@/lib/capy';
import {
  accountBalances,
  breaksPocket,
  findShortage,
  placeName,
  pocketIdOf,
  transferKind,
  transferLabel,
  type Shortage,
} from '@/lib/accounts';
import { primeCheer } from '@/lib/cheer';
import { filterByPeriod, formatDateId, formatRupiah, getTodayDateStr, listForPeriod } from '@/lib/finance-utils';
import type { AccountItem, AppTab, PeriodFilter, TransactionItem, TransferItem } from '@/lib/types';

interface NavItem {
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: IkonName;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Ringkasan', shortLabel: 'Ringkasan', icon: 'beranda' },
  { id: 'transactions', label: 'Transaksi', shortLabel: 'Transaksi', icon: 'catat' },
  { id: 'heatmap', label: 'Peta Masuk & Keluar', shortLabel: 'Peta', icon: 'peta' },
  { id: 'ocr', label: 'Pindai Struk', shortLabel: 'Struk', icon: 'kamera' },
  { id: 'budgets', label: 'Anggaran', shortLabel: 'Anggaran', icon: 'target' },
  { id: 'reports', label: 'Laporan', shortLabel: 'Laporan', icon: 'grafik' },
];
/** Bilah bawah ponsel hanya memuat yang paling sering dibuka; Peta ada di menu kiri atas */
const BOTTOM_ITEMS = NAV_ITEMS.filter((item) => item.id !== 'heatmap');
const ACCOUNTS_ITEM: NavItem = { id: 'accounts', label: 'Akun & Transfer', shortLabel: 'Akun', icon: 'kartu' };
const PROFILE_ITEM: NavItem = { id: 'profile', label: 'Profil', shortLabel: 'Profil', icon: 'kepala' };

const PAGES: Record<AppTab, { title: string; subtitle: string; pose?: MascotPose }> = {
  // Ringkasan memakai kapibara di kartu saldonya sendiri
  overview: { title: 'Ringkasan Keuangan', subtitle: 'Kondisi saku Anda dalam sekali lihat.' },
  transactions: {
    title: 'Catatan Transaksi',
    subtitle: 'Semua uang masuk dan keluar, tercatat rapi.',
    pose: 'mikir',
  },
  heatmap: {
    title: 'Peta Pemasukan & Pengeluaran',
    subtitle: 'Lihat di mana dan kapan uang masuk dan keluar.',
    pose: 'jelajah',
  },
  ocr: {
    title: 'Pindai Struk Otomatis',
    subtitle: 'Foto struknya, isinya langsung jadi catatan.',
    pose: 'struk',
  },
  budgets: {
    title: 'Anggaran & Kantong Tabungan',
    subtitle: 'Jaga batas belanja sambil mengisi tabungan.',
    pose: 'nabung',
  },
  reports: {
    title: 'Laporan Keuangan',
    subtitle: 'Pantau ke mana saja uang Anda mengalir.',
    pose: 'raja',
  },
  accounts: {
    title: 'Akun & Transfer',
    subtitle: 'Uang Anda di bank, e-wallet, dan dompet.',
    pose: 'investasi',
  },
  profile: {
    title: 'Profil Saya',
    subtitle: 'Identitas, cadangan, dan pengaturan data Anda.',
    pose: 'santai',
  },
};

function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`font-display leading-none font-semibold whitespace-nowrap ${className}`}>
      <span className="text-[#fbeecb]">Cuan</span>
      <span className="text-[#a9cfb0]">Chill</span>
    </span>
  );
}

/** Bilah status HP mengikuti warna kepala halaman, juga di mode gelap. */
const paintStatusBar = () =>
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--brand').trim());

export function AppShell() {
  const { user, authReady, authError, clearAuthError } = useFirebaseAuth();
  const {
    mode,
    loading,
    syncError,
    transactions,
    budgets,
    goals,
    wealth,
    saveWealth,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    categories,
    addGoal,
    pending,
    syncProblem,
    deleteGoal,
    saveAccount,
    saveTransfer,
    deleteTransfer,
    demo,
    blank,
    profile,
    resetData,
    photos,
    deviceCount,
    copyDeviceData,
    clearSyncError,
  } = useStore();

  const [activeTab, setActiveTab] = useState<AppTab>('overview');
  const [period, setPeriod] = useState<PeriodFilter>('3m');
  const [reportSection, setReportSection] = useState<ReportSection>('summary');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [transfer, setTransfer] = useState<TransferItem | TransferDraft | null>(null);
  const [accountChoice, setAccountChoice] = useState('all');
  const [resetOpen, setResetOpen] = useState(false);
  const [saved, setSaved] = useState<SavedRecord | null>(null);
  const [dayOpen, setDayOpen] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [shortage, setShortage] = useState<{ info: Shortage; answer: (choice: ShortageAnswer) => void } | null>(null);
  const [fixing, setFixing] = useState<{ account: AccountItem; balance: number } | null>(null);
  const [scannerOpened, setScannerOpened] = useState(false);
  const [capyOpen, setCapyOpen] = useState(false);
  const capyChoice = useCapyChoice();
  useBackClose(mobileMenuOpen, () => setMobileMenuOpen(false));
  const detailTx = detailId ? transactions.find((t) => t.id === detailId) : undefined;

  useEffect(() => {
    let raf = 0;
    try {
      const saved = window.localStorage.getItem('sakujelas_theme');
      if (saved === 'dark') {
        document.documentElement.classList.add('dark');
        paintStatusBar();
        raf = window.requestAnimationFrame(() => {
          setDarkMode(true);
        });
      }
    } catch {
      // ignore
    }
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    // Berkasnya hanya ada di build Cloudflare. Ditunda supaya tidak berebut jaringan dengan halaman ini.
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const timer = window.setTimeout(() => navigator.serviceWorker.register('/sw.js').catch(() => {}), 3000);
    return () => window.clearTimeout(timer);
  }, []);

  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      paintStatusBar();
      try {
        window.localStorage.setItem('sakujelas_theme', next ? 'dark' : 'light');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const places = { accounts: wealth.accounts, goals };
  const today = getTodayDateStr();
  const periodTransactions = useMemo(
    () => filterByPeriod(transactions, period, today),
    [transactions, period, today]
  );
  const listedTransactions = useMemo(
    () => listForPeriod(transactions, period, today),
    [transactions, period, today]
  );
  const periodTransfers = useMemo(
    () => filterByPeriod(wealth.transfers, period, today),
    [wealth.transfers, period, today]
  );
  const listedTransfers = useMemo(
    () => listForPeriod(wealth.transfers, period, today),
    [wealth.transfers, period, today]
  );

  // Pesan login muncul di atas halaman, jadi harus terlihat walau tombolnya ditekan dari bawah
  useEffect(() => {
    if (authError) window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [authError]);

  const openTab = (tab: AppTab) => {
    if (tab === 'ocr') setScannerOpened(true);
    setActiveTab(tab);
    window.scrollTo({ top: 0 });
  };

  /** Kantong tabungan ada di bawah daftar kategori, jadi halamannya langsung digulir ke sana. */
  const openPockets = () => {
    openTab('budgets');
    requestAnimationFrame(() => document.getElementById('kantong')?.scrollIntoView());
  };

  const handleOpenAdd = () => {
    // Gambar popup diunduh lebih dulu supaya langsung muncul saat data tersimpan
    new Image().src = `/stiker/${capyChoice ?? 'l'}/gajian-lompat.webp`;
    setSaved(null);
    setEditingTx(null);
    setTransfer(null);
    setModalOpen(true);
  };

  /** Tanpa data: transfer baru */
  const handleOpenTransfer = (next: TransferItem | TransferDraft = {}) => {
    if (!('id' in next)) handleOpenAdd();
    setEditingTx(null);
    setTransfer(next);
    setModalOpen(true);
  };

  /**
   * Bertanya dulu bila saldonya tidak cukup. null: pengguna kembali ke form, jadi tidak ada yang
   * disimpan. `cover` mencatat transfer penutupnya setelah catatannya sendiri berhasil disimpan.
   */
  const settleShortage = async (
    spend: { accountId?: string; to?: string; amount: number; date: string; time: string; purpose: string },
    editingId?: string
  ): Promise<{ note: string; cover: () => void } | null> => {
    const info = findShortage(wealth, transactions, spend, getTodayDateStr(), editingId);
    if (!info) return { note: '', cover: () => {} };
    const choice = await new Promise<ShortageAnswer>((answer) => setShortage({ info, answer }));
    setShortage(null);
    if (choice === 'fix') {
      const now = accountBalances(wealth, transactions, getTodayDateStr()).get(info.account.id) ?? 0;
      setFixing({ account: info.account, balance: now });
    }
    if (choice === 'fix' || !choice) return null;
    if (choice === 'debt') {
      const minus = formatRupiah(spend.amount - info.balance);
      return { note: `Saldo ${info.account.name} minus ${minus}, dihitung utang`, cover: () => {} };
    }
    const source = info.sources.find((a) => a.account.id === choice.from)!.account;
    return {
      note: `${formatRupiah(info.short)} diambil dari ${source.name}`,
      cover: () =>
        saveTransfer({
          from: source.id,
          to: info.account.id,
          amount: info.short,
          date: spend.date,
          time: spend.time,
          notes: `Menutup kekurangan saldo untuk ${spend.purpose}`,
        }),
    };
  };

  const handleSaveTransfer = async (data: TransferInput, editingId?: string) => {
    primeCheer();
    const settled = pocketIdOf(data.from)
      ? { note: '', cover: () => {} }
      : await settleShortage({ ...data, accountId: data.from, purpose: `transfer ke ${placeName(data.to, places)}` }, editingId);
    if (!settled) return false;
    const settles = !editingId && Boolean(transfer && 'settles' in transfer && transfer.settles);
    saveTransfer(data, editingId, settles);
    settled.cover();
    if (!listForPeriod([data], period).length) setPeriod('all');
    if (editingId) {
      showToast(settled.note || 'Perubahan transfer berhasil disimpan.');
      return true;
    }
    setSaved({
      icon: pocketIdOf(data.from) || pocketIdOf(data.to) ? 'celeng' : 'transfer',
      title: transferLabel(data, places),
      amount: data.amount,
      type: 'transfer',
      note: settled.note || data.notes || transferKind(data),
    });
    return true;
  };

  const handleAddGoal = async (goal: GoalInput, first: FirstFill | null) => {
    if (!first) {
      await attempt(addGoal(goal), `Kantong ${goal.name} dibuat.`);
      return true;
    }
    primeCheer();
    const now = { date: getTodayDateStr(), time: new Date().toTimeString().slice(0, 5) };
    const settled = await settleShortage({ accountId: first.from, amount: first.amount, ...now, purpose: `kantong ${goal.name}` });
    if (!settled) return false;
    await addGoal(goal, { ...first, ...now, notes: '' });
    settled.cover();
    setSaved({
      icon: 'celeng',
      title: `${placeName(first.from, places)} ke kantong ${goal.name}`,
      amount: first.amount,
      type: 'transfer',
      note: settled.note || 'Isi kantong tabungan',
    });
    return true;
  };

  const handleDeleteTransfer = (id: string) => {
    const item = wealth.transfers.find((t) => t.id === id);
    if (!item) return;
    const broken = breaksPocket(wealth.transfers, id, null, getTodayDateStr());
    if (broken) {
      showToast(`Sebagian uang ini sudah diambil dari ${placeName(item.to, places)}. Hapus dulu pengambilannya.`);
      return;
    }
    const pocket = pocketIdOf(item.from) || pocketIdOf(item.to);
    askRemoval({
      title: `Hapus transfer ${transferLabel(item, places)}?`,
      body: item.settles
        ? `Saldo ${placeName(item.from, places)} bertambah ${formatRupiah(item.amount)}. Isi kantongnya tetap, tetapi akun asalnya tidak tercatat lagi.`
        : `${pocket ? 'Saldo akun dan isi kantong' : 'Saldo kedua akun'} kembali seperti sebelum ${formatRupiah(item.amount)} ini dipindahkan.`,
      run: () => {
        deleteTransfer(id);
        showToast('Transfer dihapus.');
      },
    });
  };

  const handleOpenDetail = (tx: TransactionItem) => setDetailId(tx.id);

  const handleOpenEdit = (tx: TransactionItem) => {
    setDetailId(null);
    setDayOpen(null);
    setEditingTx(tx);
    setTransfer(null);
    setModalOpen(true);
  };

  /** false: pengguna kembali ke form dan belum ada yang disimpan. */
  const handleSaveTx = async (
    data: Omit<TransactionItem, 'id' | 'ownerId'>,
    photo?: PhotoChange,
    editingId?: string
  ): Promise<boolean> => {
    primeCheer();
    const settled =
      data.type === 'expense' ? await settleShortage({ ...data, purpose: data.merchant }, editingId) : { note: '', cover: () => {} };
    if (!settled) return false;
    if (editingId) await updateTransaction(editingId, data, photo);
    else await addTransaction(data, photo);
    settled.cover();
    // Struk lama bisa berada di luar rentang yang dipilih, lalu catatannya seperti tidak tersimpan
    if (!listForPeriod([data], period).length) setPeriod('all');
    if (editingId) showToast(settled.note || 'Perubahan transaksi berhasil disimpan.');
    else {
      setSaved({
        icon: categories.style(data.category).icon,
        title: data.merchant,
        amount: data.amount,
        type: data.type,
        note: settled.note || data.location,
      });
    }
    return true;
  };
  const closeSaved = useCallback(() => setSaved(null), []);

  /** Kegagalan jaringan diberitahukan, bukan hilang diam-diam. */
  const attempt = async (job: Promise<unknown>, done: string) => {
    try {
      await job;
      showToast(done);
    } catch {
      showToast('Belum berhasil. Periksa koneksi internet, lalu coba lagi.');
    }
  };
  const handleDeleteTx = (id: string) => {
    const tx = transactions.find((t) => t.id === id);
    if (!tx) return;
    const kind = tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
    askRemoval({
      title: `Hapus ${tx.merchant}?`,
      body: `${kind} ${formatRupiah(tx.amount)} pada ${formatDateId(tx.date)}${photos[id] ? ' beserta fotonya' : ''} akan hilang dan tidak bisa dikembalikan.`,
      run: () => {
        setDetailId(null);
        void attempt(deleteTransaction(id), 'Transaksi dihapus.');
      },
    });
  };

  const page = PAGES[activeTab];
  const savedWhere =
    mode === 'local'
      ? 'Tersimpan di perangkat ini'
      : !pending
        ? syncProblem === 'offline'
          ? 'Sedang offline, menampilkan catatan terakhir'
          : 'Tersimpan di akun Anda'
        : syncProblem
          ? `${pending} perubahan menunggu ${syncProblem === 'offline' ? 'internet' : 'dikirim ke akun Anda'}`
          : 'Mengirim ke akun Anda...';
  const userName = profile.username || user?.email || 'Pengguna';
  const isEmpty = !loading && blank;

  return (
    <div className="relative isolate min-h-screen bg-canvas text-ink">
      <Doodles />

      {/* Papan logo dan navigasi (desktop) */}
      <header className="sticky top-0 z-30 hidden bg-canvas/95 px-8 pt-5 pb-3 lg:block">
        <div className="mx-auto flex max-w-[1240px] items-center">
          <button
            type="button"
            onClick={() => openTab('overview')}
            aria-label="CuanChill, ke Ringkasan"
            className="relative z-10 flex h-[84px] shrink-0 items-center gap-3 rounded-2xl border-2 border-brand-strong bg-brand px-4 shadow-card"
          >
            <LogoMark className="h-14 w-14 xl:h-16 xl:w-16" />
            <span className="hidden text-left xl:block">
              <Wordmark className="text-[28px]" />
              <span className="mt-1 block text-[13px] text-white/90">Catat Santai, Kantong Aman</span>
            </span>
          </button>

          <div className="-ml-1 flex h-[74px] min-w-0 flex-1 items-center gap-3 rounded-r-2xl border-2 border-edge bg-surface pr-3.5 pl-4 shadow-card">
            <nav aria-label="Navigasi utama" className="flex min-w-0 flex-1 items-center gap-1 xl:gap-1.5">
              {[...NAV_ITEMS, ACCOUNTS_ITEM].map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openTab(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-w-0 flex-col items-center rounded-xl border-2 px-2 pt-0.5 pb-1 font-display text-sm leading-tight whitespace-nowrap transition-colors xl:px-3 ${
                      active
                        ? 'border-sage-edge bg-sage font-medium text-on-tint shadow-btn'
                        : 'border-transparent text-ink hover:bg-sunken'
                    }`}
                  >
                    <Ikon name={item.icon} className="h-9 w-9" />
                    <span className="max-w-full truncate">{item.shortLabel}</span>
                  </button>
                );
              })}
            </nav>

            <button type="button" onClick={handleOpenAdd} className={`${btnPrimary} px-3 py-1.5`}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Catat
            </button>

            <div className="flex shrink-0 items-center gap-1 border-l-2 border-line pl-2">
              <IconButton
                aria-label={darkMode ? 'Mode terang' : 'Mode gelap'}
                title={darkMode ? 'Mode terang' : 'Mode gelap'}
                onClick={toggleTheme}
              >
                {darkMode ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
              </IconButton>
              <button
                type="button"
                onClick={() => openTab('profile')}
                aria-current={activeTab === 'profile' ? 'page' : undefined}
                title={user ? `Profil ${userName}` : 'Profil'}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                  activeTab === 'profile' ? 'border-cta-edge bg-cta' : 'border-line-strong bg-sunken hover:border-edge'
                }`}
              >
                <span className="sr-only">{user ? `Profil, masuk sebagai ${userName}` : 'Profil'}</span>
                <Ikon name="kepala" className="h-8 w-8" />
              </button>
              {authReady && !user && (
                <GoogleButton className="ml-1 gap-1.5 px-2.5 py-1.5 shadow-none">Masuk</GoogleButton>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Bilah atas ponsel */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b-2 border-brand-strong bg-brand px-4 text-white sm:px-6 lg:hidden">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Buka menu navigasi"
            className="-ml-2 rounded-lg p-2 hover:bg-white/15"
          >
            <Menu className="h-5 w-5" />
          </button>
          <LogoMark className="h-11 w-11 shrink-0" />
          <Wordmark className="ml-1 text-xl max-[359px]:hidden" />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={handleOpenAdd} className={`${btnPrimary} px-3 py-1.5 shadow-none`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Catat
          </button>
          <button
            type="button"
            onClick={() => openTab('profile')}
            aria-label="Profil"
            aria-current={activeTab === 'profile' ? 'page' : undefined}
            className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-cta-edge bg-[#fbeecb]"
          >
            <Ikon name="kepala" className="h-8 w-8" />
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-slate-950/55"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-[260px] max-w-[82vw] bg-surface h-full flex flex-col border-r-2 border-edge p-4"
            >
              <div className="flex items-center justify-between pb-4 border-b border-line">
                <span className="flex items-center gap-2.5 rounded-xl border-2 border-brand-strong bg-brand py-1.5 pr-3.5 pl-2">
                  <LogoMark className="h-9 w-9" />
                  <Wordmark className="text-lg" />
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Tutup menu"
                  className="p-1.5 rounded-lg text-ink-3 hover:bg-sunken-strong"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav aria-label="Menu" className="min-h-0 flex-1 space-y-1 overflow-y-auto py-4">
                {[...NAV_ITEMS, ACCOUNTS_ITEM, PROFILE_ITEM].map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        openTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center gap-3 rounded-xl border-2 px-2.5 py-1.5 text-left font-display text-base ${
                        active
                          ? 'border-sage-edge bg-sage text-on-tint'
                          : 'border-transparent text-ink'
                      }`}
                    >
                      <Ikon name={item.icon} className="-my-1 h-9 w-9" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
              <div className="pt-4 border-t border-line space-y-2">
                {authReady && !user && (
                  <GoogleButton onStart={() => setMobileMenuOpen(false)} className="w-full px-3">
                    Masuk dengan Google
                  </GoogleButton>
                )}
                {user && <p className="truncate px-3 text-sm text-ink-3">Masuk sebagai {userName}</p>}
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-ink-2"
                >
                  <span>{darkMode ? 'Mode terang' : 'Mode gelap'}</span>
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setCapyOpen(true);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-sm text-ink-2"
                >
                  <span>Ganti kapibara</span>
                  <Ikon name="kepala" className="-mr-1.5" />
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="mx-auto max-w-[1304px]">
        {/* Notifications / Errors */}
        {(authError || syncError) && (
          <div className="px-4 sm:px-6 lg:px-8 pt-4">
            <div
              role="alert"
              className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-warn-soft border-2 border-warn/40 text-sm text-warn"
            >
              <span>{authError || syncError}</span>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  clearSyncError();
                }}
                aria-label="Tutup peringatan"
                className="p-1 rounded hover:bg-warn-soft"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Judul halaman dan filter periode */}
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-4 pt-5 sm:px-6 lg:px-8 lg:pt-4">
          <div className="flex min-w-0 items-end justify-between gap-3 max-sm:w-full sm:gap-4">
            <div className="min-w-0 pb-1">
              <h1 className="text-[26px] leading-tight font-semibold text-balance text-ink sm:text-[32px]">
                {page.title}
              </h1>
              <p className="mt-0.5 text-[15px] text-ink-2 sm:text-base">{page.subtitle}</p>
            </div>
            {page.pose && (
              <Mascot pose={page.pose} className="no-print -mb-1 h-20 shrink-0 sm:h-32" />
            )}
          </div>

          {/* Tingginya tetap, supaya isi halaman tidak bergeser di bagian yang tidak memakai filter waktu */}
          <div className="no-print flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 max-sm:w-full">
            <p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-3 max-sm:flex-1 max-sm:basis-28">
              <span role="status">{demo && !pending ? 'Berisi data contoh' : savedWhere}</span>
              {demo && (
                <button
                  type="button"
                  onClick={() => {
                    openTab('profile');
                    setResetOpen(true);
                  }}
                  className={linkButton}
                >
                  Mulai dari nol
                </button>
              )}
            </p>
            {(activeTab === 'overview' ||
              activeTab === 'transactions' ||
              activeTab === 'heatmap' ||
              (activeTab === 'reports' && (reportSection === 'summary' || reportSection === 'flow'))) && (
              <PeriodPicker value={period} onChange={setPeriod} />
            )}
          </div>
        </div>

        {/* Active View Content */}
        <main className="px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pb-12">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-28 rounded-2xl border-2 border-line bg-sunken-strong animate-pulse"
                />
              ))}
            </div>
          ) : (
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'overview' && (
                <OverviewView
                  transactions={periodTransactions}
                  allTransactions={transactions}
                  transfers={periodTransfers}
                  period={period}
                  budgets={budgets}
                  wealth={wealth}
                  onNavigate={openTab}
                  onShowUpcoming={() => {
                    setPeriod('all');
                    openTab('transactions');
                  }}
                  onAddNew={handleOpenAdd}
                  onOpen={handleOpenDetail}
                  onEdit={handleOpenEdit}
                  onDelete={handleDeleteTx}
                  onImportDemo={() => void attempt(resetData('demo'), 'Data contoh sudah dimuat.')}
                  isEmpty={isEmpty}
                  onManagePockets={openPockets}
                  deviceCount={deviceCount}
                  onCopyDevice={() => void attempt(copyDeviceData(), 'Catatan perangkat sudah disalin ke akun.')}
                />
              )}

              {activeTab === 'transactions' && (
                <TransactionsView
                  transactions={listedTransactions}
                  allTransactions={transactions}
                  transfers={listedTransfers}
                  accounts={wealth.accounts}
                  accountChoice={accountChoice}
                  onAccountChoice={setAccountChoice}
                  onEditTransfer={handleOpenTransfer}
                  onDeleteTransfer={handleDeleteTransfer}
                  onAddNew={handleOpenAdd}
                  onOpen={handleOpenDetail}
                  onEdit={handleOpenEdit}
                  onDelete={handleDeleteTx}
                />
              )}

              {activeTab === 'heatmap' && (
                <HeatmapView
                  transactions={periodTransactions}
                  allTransactions={transactions}
                  onOpen={handleOpenDetail}
                  onOpenDay={setDayOpen}
                  onEdit={handleOpenEdit}
                  onAddNew={handleOpenAdd}
                />
              )}

              {activeTab === 'budgets' && (
                <BudgetsView
                  budgets={budgets}
                  transactions={transactions}
                  onToast={showToast}
                  onAddGoal={handleAddGoal}
                  onTransfer={handleOpenTransfer}
                  onDeleteGoal={(id, into) => void attempt(deleteGoal(id, into), 'Kantong dihapus.')}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsView
                  transactions={periodTransactions}
                  allTransactions={transactions}
                  period={period}
                  transfers={periodTransfers}
                  section={reportSection}
                  onSectionChange={setReportSection}
                  wealth={wealth}
                  onWealthChange={saveWealth}
                  onOpenDay={setDayOpen}
                  onManageAccounts={() => openTab('accounts')}
                  onManagePockets={openPockets}
                />
              )}

              {activeTab === 'accounts' && (
                <AccountsView
                  onTransfer={handleOpenTransfer}
                  onEditTransfer={handleOpenTransfer}
                  onDeleteTransfer={handleDeleteTransfer}
                  onShowTransactions={(id) => {
                    setAccountChoice(id);
                    openTab('transactions');
                  }}
                />
              )}

              {activeTab === 'profile' && (
                <ProfileView
                  darkMode={darkMode}
                  onToggleTheme={toggleTheme}
                  onChangeCapy={() => setCapyOpen(true)}
                  onNotify={showToast}
                  resetOpen={resetOpen}
                  onResetOpen={setResetOpen}
                />
              )}
            </motion.div>
          )}
          {/* Tetap terpasang sejak pertama dibuka supaya hasil pindai tidak hilang saat pindah halaman */}
          {!loading && scannerOpened && (
            <div hidden={activeTab !== 'ocr'}>
              <OcrScannerView key={user?.uid ?? 'perangkat'} onSaveTransaction={handleSaveTx} />
            </div>
          )}
        </main>
      </div>

      {/* Compact Mobile Bottom Nav (height 56px, well under 15% of 844px mobile viewport) */}
      <nav
        aria-label="Navigasi cepat bawah"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-surface border-t-2 border-edge grid grid-cols-5 pb-[env(safe-area-inset-bottom)]"
      >
        {BOTTOM_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => openTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`h-16 flex flex-col items-center justify-center gap-0.5 font-display text-[11px] min-[380px]:text-xs min-w-0 ${
                active ? 'font-medium text-ink' : 'text-ink-3'
              }`}
            >
              <span
                className={`rounded-full border-2 px-2 ${active ? 'border-sage-edge bg-sage' : 'border-transparent'}`}
              >
                <Ikon name={item.icon} className="h-8 w-8" />
              </span>
              <span className="truncate max-w-full">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Add / Edit Transaction Modal */}
      <TransactionModal
        open={modalOpen}
        editing={editingTx}
        transfer={transfer}
        onClose={() => {
          setModalOpen(false);
          setEditingTx(null);
        }}
        onSave={handleSaveTx}
        onSaveTransfer={handleSaveTransfer}
        onAddAccount={() => {
          setModalOpen(false);
          openTab('accounts');
        }}
      />

      {dayOpen && (
        <DaySheet
          date={dayOpen}
          transactions={transactions}
          onClose={() => setDayOpen(null)}
          onOpen={handleOpenDetail}
        />
      )}
      {detailTx && (
        <TransactionDetail
          key={detailTx.id}
          tx={detailTx}
          onClose={() => setDetailId(null)}
          onEdit={handleOpenEdit}
          onDelete={handleDeleteTx}
        />
      )}
      {shortage && <ShortageSheet shortage={shortage.info} onAnswer={shortage.answer} />}
      {fixing && (
        <AccountSheet
          account={fixing.account}
          balance={fixing.balance}
          onSave={(input) => {
            saveAccount(input, fixing.account.id);
            showToast(`Saldo ${input.name} sudah dibetulkan. Simpan lagi catatannya.`);
          }}
          onClose={() => setFixing(null)}
        />
      )}
      {(capyChoice === null || capyOpen) && (
        <CapyDialog
          current={capyChoice ?? null}
          signedIn={Boolean(user)}
          onClose={() => setCapyOpen(false)}
        />
      )}

      <RemovalSheet />
      <SuccessDialog saved={saved} onClose={closeSaved} onAddMore={handleOpenAdd} />

      {/* Non-intrusive Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            role="status"
            className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 px-4 py-2.5 rounded-xl border-2 border-brand-strong bg-brand text-white font-display text-[15px] shadow-card"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
