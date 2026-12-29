'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { LogIn, LogOut, Menu, Moon, Plus, RotateCcw, Sun, X } from 'lucide-react';
import { useFirebaseAuth } from './FirebaseProvider';
import { useStore, type PhotoChange } from './StoreProvider';
import { OverviewView } from './OverviewView';
import { TransactionsView } from './TransactionsView';
import { HeatmapView } from './HeatmapView';
import { OcrScannerView } from './OcrScannerView';
import { BudgetsView } from './BudgetsView';
import { ReportsView, type ReportSection } from './ReportsView';
import { CapyDialog } from './CapyDialog';
import { Ikon, type IkonName } from './Ikon';
import { SuccessDialog, type SavedTransaction } from './SuccessDialog';
import { TransactionModal } from './TransactionModal';
import { DaySheet, TransactionDetail } from './TransactionSheets';
import { Doodles, LogoMark, Mascot, type MascotPose } from './Mascot';
import { IconButton, Segmented, btnPrimary, btnSecondary, linkButton } from './ui';
import { useCapyChoice } from '@/lib/capy';
import { primeCheer } from '@/lib/cheer';
import { filterByPeriod } from '@/lib/finance-utils';
import type { AppTab, PeriodFilter, TransactionItem } from '@/lib/types';

const NAV_ITEMS: { id: AppTab; label: string; shortLabel: string; icon: IkonName }[] = [
  { id: 'overview', label: 'Ringkasan', shortLabel: 'Ringkasan', icon: 'beranda' },
  { id: 'transactions', label: 'Transaksi', shortLabel: 'Transaksi', icon: 'catat' },
  { id: 'heatmap', label: 'Peta Masuk & Keluar', shortLabel: 'Peta', icon: 'peta' },
  { id: 'ocr', label: 'Pindai Struk', shortLabel: 'Struk', icon: 'kamera' },
  { id: 'budgets', label: 'Anggaran', shortLabel: 'Anggaran', icon: 'target' },
  { id: 'reports', label: 'Laporan', shortLabel: 'Laporan', icon: 'grafik' },
];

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
};

function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`font-display leading-none font-semibold whitespace-nowrap ${className}`}>
      <span className="text-[#fbeecb]">Cuan</span>
      <span className="text-[#a9cfb0]">Chill</span>
    </span>
  );
}

export function AppShell() {
  const { user, authReady, authError, signingIn, signInWithGoogle, logOut, clearAuthError } =
    useFirebaseAuth();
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
    upsertBudget,
    deleteBudget,
    addGoal,
    updateGoalAmount,
    deleteGoal,
    importDemoToCloud,
    resetLocalDemo,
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
  const [saved, setSaved] = useState<SavedTransaction | null>(null);
  const [dayOpen, setDayOpen] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [capyOpen, setCapyOpen] = useState(false);
  const capyChoice = useCapyChoice();
  const detailTx = detailId ? transactions.find((t) => t.id === detailId) : undefined;

  useEffect(() => {
    let raf = 0;
    try {
      const saved = window.localStorage.getItem('sakujelas_theme');
      if (saved === 'dark') {
        document.documentElement.classList.add('dark');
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

  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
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

  const periodTransactions = useMemo(
    () => filterByPeriod(transactions, period),
    [transactions, period]
  );

  const handleOpenAdd = () => {
    // Gambar popup diunduh lebih dulu supaya langsung muncul saat data tersimpan
    new Image().src = `/stiker/${capyChoice ?? 'l'}/gajian-lompat.webp`;
    setSaved(null);
    setEditingTx(null);
    setModalOpen(true);
  };

  const handleOpenDetail = (tx: TransactionItem) => setDetailId(tx.id);

  const handleOpenEdit = (tx: TransactionItem) => {
    setDetailId(null);
    setDayOpen(null);
    setEditingTx(tx);
    setModalOpen(true);
  };

  const saveNew = async (data: Omit<TransactionItem, 'id' | 'ownerId'>, photo?: PhotoChange) => {
    primeCheer();
    await addTransaction(data, photo);
    setSaved(data);
  };
  const closeSaved = useCallback(() => setSaved(null), []);

  const handleSaveModal = async (
    data: Omit<TransactionItem, 'id' | 'ownerId'>,
    editingId?: string,
    photo?: PhotoChange
  ) => {
    if (editingId) {
      await updateTransaction(editingId, data, photo);
      showToast('Perubahan transaksi berhasil disimpan.');
    } else {
      await saveNew(data, photo);
    }
  };

  const handleDeleteTx = async (id: string) => {
    await deleteTransaction(id);
    showToast('Transaksi dihapus.');
  };

  const page = PAGES[activeTab];
  const userName = user?.displayName || user?.email || 'Pengguna';
  const handleResetDemo = () => {
    resetLocalDemo();
    showToast('Data contoh lokal dikembalikan.');
  };

  const isCloudEmpty = mode === 'cloud' && !loading && transactions.length === 0;

  return (
    <div className="relative isolate min-h-screen bg-canvas text-ink">
      <Doodles />

      {/* Papan logo dan navigasi (desktop) */}
      <header className="sticky top-0 z-30 hidden bg-canvas/95 px-8 pt-5 pb-3 lg:block">
        <div className="mx-auto flex max-w-[1240px] items-center">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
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
              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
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
              <IconButton aria-label="Ganti kapibara" title="Ganti kapibara" onClick={() => setCapyOpen(true)}>
                <Ikon name="kepala" className="h-9 w-9" />
              </IconButton>
              {authReady && user ? (
                <>
                  <span
                    title={userName}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-cta-edge bg-cta font-display font-medium text-on-tint"
                  >
                    <span className="sr-only">Masuk sebagai {userName}</span>
                    <span aria-hidden="true">{userName.slice(0, 1).toUpperCase()}</span>
                  </span>
                  <IconButton
                    aria-label="Keluar dari akun"
                    title="Keluar dari akun"
                    onClick={() => void logOut()}
                  >
                    <LogOut className="h-[18px] w-[18px]" />
                  </IconButton>
                </>
              ) : (
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void signInWithGoogle()}
                  title="Masuk dengan Google"
                  className="inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 font-display text-[15px] whitespace-nowrap text-ink hover:bg-sunken disabled:opacity-60"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  {signingIn ? 'Sebentar...' : 'Masuk'}
                </button>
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
          <Wordmark className="ml-1 text-xl" />
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className={`${btnPrimary} px-3 py-1.5 shadow-none`}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Catat
        </button>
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
              <nav className="flex-1 py-4 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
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
                {user ? (
                  <button
                    type="button"
                    onClick={() => {
                      void logOut();
                      setMobileMenuOpen(false);
                    }}
                    className={`${btnSecondary} w-full`}
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Keluar ({user.displayName || user.email})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      void signInWithGoogle();
                      setMobileMenuOpen(false);
                    }}
                    className={`${btnSecondary} w-full px-3`}
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Masuk dengan Google
                  </button>
                )}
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

          <div className="no-print flex flex-col gap-2 max-sm:w-full sm:items-end">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-3">
              {mode === 'cloud' ? (
                'Tersimpan di akun Anda'
              ) : (
                <>
                  Data contoh, tersimpan di perangkat ini
                  <button type="button" onClick={handleResetDemo} className={linkButton}>
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Kembalikan
                    <span className="sr-only">data contoh</span>
                  </button>
                </>
              )}
            </p>
            {(activeTab === 'overview' ||
              activeTab === 'transactions' ||
              activeTab === 'heatmap' ||
              (activeTab === 'reports' && (reportSection === 'summary' || reportSection === 'flow'))) && (
              <Segmented
                label="Filter rentang waktu"
                value={period}
                onChange={setPeriod}
                className="max-sm:grid max-sm:w-full max-sm:grid-cols-5 max-sm:gap-1 max-sm:*:px-0 max-[400px]:*:text-[13px]"
                options={[
                  { id: '1d', label: '1 hari' },
                  { id: '7d', label: '7 hari' },
                  { id: '1m', label: '30 hari' },
                  { id: '3m', label: '3 bulan' },
                  { id: 'all', label: 'Semua' },
                ]}
              />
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
                  budgets={budgets}
                  onNavigate={setActiveTab}
                  onAddNew={handleOpenAdd}
                  onOpen={handleOpenDetail}
                  onEdit={handleOpenEdit}
                  onDelete={(id) => void handleDeleteTx(id)}
                  onImportDemo={() => void importDemoToCloud()}
                  isCloudEmpty={isCloudEmpty}
                />
              )}

              {activeTab === 'transactions' && (
                <TransactionsView
                  transactions={periodTransactions}
                  allTransactions={transactions}
                  onAddNew={handleOpenAdd}
                  onOpen={handleOpenDetail}
                  onEdit={handleOpenEdit}
                  onDelete={(id) => void handleDeleteTx(id)}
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

              {activeTab === 'ocr' && (
                <OcrScannerView
                  onSaveTransaction={saveNew}
                />
              )}

              {activeTab === 'budgets' && (
                <BudgetsView
                  budgets={budgets}
                  goals={goals}
                  transactions={transactions}
                  onUpsertBudget={upsertBudget}
                  onDeleteBudget={deleteBudget}
                  onAddGoal={addGoal}
                  onUpdateGoalAmount={updateGoalAmount}
                  onDeleteGoal={deleteGoal}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsView
                  transactions={periodTransactions}
                  allTransactions={transactions}
                  section={reportSection}
                  onSectionChange={setReportSection}
                  wealth={wealth}
                  onWealthChange={saveWealth}
                  onOpenDay={setDayOpen}
                />
              )}
            </motion.div>
          )}
        </main>
      </div>

      {/* Compact Mobile Bottom Nav (height 56px, well under 15% of 844px mobile viewport) */}
      <nav
        aria-label="Navigasi cepat bawah"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-surface border-t-2 border-edge grid grid-cols-6 pb-[env(safe-area-inset-bottom)]"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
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
        onClose={() => {
          setModalOpen(false);
          setEditingTx(null);
        }}
        onSave={handleSaveModal}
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
          onDelete={(id) => void handleDeleteTx(id)}
        />
      )}
      {(capyChoice === null || capyOpen) && (
        <CapyDialog
          current={capyChoice ?? null}
          signedIn={Boolean(user)}
          onSignIn={() => void signInWithGoogle()}
          onClose={() => setCapyOpen(false)}
        />
      )}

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
