'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  BarChart3,
  Cloud,
  LayoutDashboard,
  ListOrdered,
  LogIn,
  LogOut,
  Map,
  Menu,
  Moon,
  Plus,
  RotateCcw,
  ScanLine,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import { useFirebaseAuth } from './FirebaseProvider';
import { useStore } from './StoreProvider';
import { OverviewView } from './OverviewView';
import { TransactionsView } from './TransactionsView';
import { HeatmapView } from './HeatmapView';
import { OcrScannerView } from './OcrScannerView';
import { BudgetsView } from './BudgetsView';
import { ReportsView } from './ReportsView';
import { TransactionModal } from './TransactionModal';
import { IconButton, PocketMark, Segmented, btnPrimary, btnSecondary } from './ui';
import { filterByPeriod } from '@/lib/finance-utils';
import type { AppTab, PeriodFilter, TransactionItem } from '@/lib/types';

const NAV_ITEMS: { id: AppTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Ringkasan', shortLabel: 'Ringkasan', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transaksi', shortLabel: 'Transaksi', icon: ListOrdered },
  { id: 'heatmap', label: 'Peta Pengeluaran', shortLabel: 'Peta', icon: Map },
  { id: 'ocr', label: 'Pindai Struk', shortLabel: 'Struk', icon: ScanLine },
  { id: 'budgets', label: 'Anggaran', shortLabel: 'Anggaran', icon: Wallet },
  { id: 'reports', label: 'Laporan', shortLabel: 'Laporan', icon: BarChart3 },
];

const PAGE_TITLES: Record<AppTab, string> = {
  overview: 'Ringkasan Keuangan',
  transactions: 'Catatan Transaksi',
  heatmap: 'Peta Pengeluaran',
  ocr: 'Pindai Struk Otomatis',
  budgets: 'Anggaran & Kantong Tabungan',
  reports: 'Laporan Keuangan',
};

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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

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
    setEditingTx(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (tx: TransactionItem) => {
    setEditingTx(tx);
    setModalOpen(true);
  };

  const handleSaveModal = async (
    data: Omit<TransactionItem, 'id' | 'ownerId'>,
    editingId?: string
  ) => {
    if (editingId) {
      await updateTransaction(editingId, data);
      showToast('Perubahan transaksi berhasil disimpan.');
    } else {
      await addTransaction(data);
      showToast('Transaksi baru berhasil dicatat.');
    }
  };

  const handleDeleteTx = async (id: string) => {
    await deleteTransaction(id);
    showToast('Transaksi dihapus.');
  };

  const isCloudEmpty = mode === 'cloud' && !loading && transactions.length === 0;

  return (
    <div className="min-h-screen flex bg-canvas text-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[248px] lg:shrink-0 lg:flex-col border-r border-line bg-surface sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-ink whitespace-nowrap"
          >
            <PocketMark />
            SakuJelas
          </button>
        </div>

        <nav
          aria-label="Navigasi utama"
          className="flex-1 p-4 space-y-1 overflow-y-auto"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-brand-soft text-brand-ink font-semibold'
                    : 'text-ink-2 hover:bg-sunken-strong hover:text-ink'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Account & Storage Footer */}
        <div className="p-4 border-t border-line space-y-3">
          {authReady && user ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-brand-soft text-brand-ink flex items-center justify-center text-xs font-semibold shrink-0">
                  {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-ink truncate">
                    {user.displayName || 'Pengguna'}
                  </p>
                  <p className="text-xs text-ink-3 truncate flex items-center gap-1">
                    <Cloud className="w-3 h-3 shrink-0" />
                    Tersinkron
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void logOut()}
                className={`${btnSecondary} w-full`}
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-ink">
                  Mode demo
                </p>
                <p className="text-xs text-ink-3 leading-snug">
                  Masuk agar catatan tersimpan di akun Anda.
                </p>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className={`${btnSecondary} w-full px-3`}
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? 'Menghubungkan...' : 'Masuk dengan Google'}
              </button>
              <button
                type="button"
                onClick={() => {
                  resetLocalDemo();
                  showToast('Data contoh lokal dikembalikan.');
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs text-ink-3 hover:text-ink"
              >
                <RotateCcw className="w-3 h-3" />
                Kembalikan data contoh
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-ink-2 hover:bg-sunken-strong transition-colors"
          >
            <span>{darkMode ? 'Mode terang' : 'Mode gelap'}</span>
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </aside>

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
              className="relative z-10 w-[260px] max-w-[82vw] bg-surface h-full flex flex-col border-r border-line p-4"
            >
              <div className="flex items-center justify-between pb-4 border-b border-line">
                <span className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-ink">
                  <PocketMark />
                  SakuJelas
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
                  const Icon = item.icon;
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
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                        active
                          ? 'bg-brand-soft text-brand-ink font-semibold'
                          : 'text-ink-2'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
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
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-ink-2"
                >
                  <span>{darkMode ? 'Mode terang' : 'Mode gelap'}</span>
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean single-row Top Bar (height 64px) */}
        <header className="h-16 sticky top-0 z-30 bg-surface border-b border-line px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 rounded-lg text-ink-2 hover:bg-sunken-strong"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-lg sm:text-xl font-bold text-ink truncate">
              {PAGE_TITLES[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleOpenAdd}
              className={btnPrimary}
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Catat transaksi</span>
              <span className="sm:hidden">Catat</span>
            </button>
          </div>
        </header>

        {/* Notifications / Errors */}
        {(authError || syncError) && (
          <div className="px-4 sm:px-6 lg:px-8 pt-4">
            <div
              role="alert"
              className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-warn-soft border border-warn/30 text-xs sm:text-sm text-warn"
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

        {/* Workspace Toolbar (Period filter kept below header per design rule) */}
        {(activeTab === 'overview' ||
          activeTab === 'transactions' ||
          activeTab === 'heatmap' ||
          activeTab === 'reports') && (
          <div className="px-4 sm:px-6 lg:px-8 pt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-3">
              {mode === 'cloud'
                ? 'Tersimpan di akun Anda'
                : 'Data contoh, tersimpan di perangkat ini'}
            </p>
            <Segmented
              label="Filter rentang waktu"
              value={period}
              onChange={setPeriod}
              options={[
                { id: '1m', label: '30 hari' },
                { id: '3m', label: '3 bulan' },
                { id: 'all', label: 'Semua' },
              ]}
            />
          </div>
        )}

        {/* Active View Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-28 lg:pb-8 max-w-[1360px] w-full mx-auto">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-28 rounded-2xl bg-sunken-strong animate-pulse"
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
                  onEdit={handleOpenEdit}
                  onDelete={(id) => void handleDeleteTx(id)}
                  onImportDemo={() => void importDemoToCloud()}
                  isCloudEmpty={isCloudEmpty}
                />
              )}

              {activeTab === 'transactions' && (
                <TransactionsView
                  transactions={periodTransactions}
                  onAddNew={handleOpenAdd}
                  onEdit={handleOpenEdit}
                  onDelete={(id) => void handleDeleteTx(id)}
                />
              )}

              {activeTab === 'heatmap' && (
                <HeatmapView
                  transactions={periodTransactions}
                  onEdit={handleOpenEdit}
                />
              )}

              {activeTab === 'ocr' && (
                <OcrScannerView
                  onSaveTransaction={addTransaction}
                  onSavedSuccess={() => showToast('Transaksi dari struk OCR berhasil disimpan.')}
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
                />
              )}
            </motion.div>
          )}
        </main>
      </div>

      {/* Compact Mobile Bottom Nav (height 56px, well under 15% of 844px mobile viewport) */}
      <nav
        aria-label="Navigasi cepat bawah"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-surface border-t border-line grid grid-cols-5 pb-[env(safe-area-inset-bottom)]"
      >
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`h-16 flex flex-col items-center justify-center gap-1 text-xs font-medium ${
                active
                  ? 'text-brand-ink'
                  : 'text-ink-3'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="truncate max-w-full px-1">{item.shortLabel}</span>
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

      {/* Non-intrusive Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            role="status"
            className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 px-4 py-2.5 rounded-xl bg-ink text-canvas text-sm font-medium shadow-lg"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
