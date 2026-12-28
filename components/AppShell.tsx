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
    <div className="min-h-screen flex bg-[#F5F7F8] dark:bg-[#0B1117] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[248px] lg:shrink-0 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111923] sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="text-xl font-bold font-[var(--font-jakarta)] tracking-tight text-[#0F766E] dark:text-teal-400 whitespace-nowrap shrink-0"
          >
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
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Account & Storage Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          {authReady && user ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-teal-100 dark:bg-teal-950 text-[#0F766E] dark:text-teal-300 flex items-center justify-center text-xs font-semibold shrink-0">
                  {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {user.displayName || 'Pengguna'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                    <Cloud className="w-3 h-3 shrink-0" />
                    Tersinkron Cloud
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void logOut()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar Akun
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Mode Demo Lokal
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  Masuk Google untuk mencadangkan data ke cloud.
                </p>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 text-xs font-medium transition-opacity disabled:opacity-60"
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
                className="w-full inline-flex items-center justify-center gap-1.5 text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Data Contoh
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <span>{darkMode ? 'Mode Terang' : 'Mode Gelap'}</span>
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
              className="fixed inset-0 bg-slate-950/50"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-[260px] max-w-[82vw] bg-white dark:bg-[#111923] h-full flex flex-col border-r border-slate-200 dark:border-slate-800 p-4"
            >
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <span className="text-lg font-bold font-[var(--font-jakarta)] text-[#0F766E] dark:text-teal-400">
                  SakuJelas
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Tutup menu"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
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
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                        active
                          ? 'bg-teal-50 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-300'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                {user ? (
                  <button
                    type="button"
                    onClick={() => {
                      void logOut();
                      setMobileMenuOpen(false);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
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
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Masuk dengan Google
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-slate-600 dark:text-slate-400"
                >
                  <span>{darkMode ? 'Mode Terang' : 'Mode Gelap'}</span>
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
        <header className="h-16 sticky top-0 z-30 bg-white/95 dark:bg-[#111923]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100 truncate whitespace-nowrap">
              {PAGE_TITLES[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleOpenAdd}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Catat Transaksi</span>
              <span className="sm:hidden">Catat</span>
            </button>
          </div>
        </header>

        {/* Notifications / Errors */}
        {(authError || syncError) && (
          <div className="px-4 sm:px-6 lg:px-8 pt-4">
            <div
              role="alert"
              className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 text-xs sm:text-sm text-amber-900 dark:text-amber-200"
            >
              <span>{authError || syncError}</span>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  clearSyncError();
                }}
                aria-label="Tutup peringatan"
                className="p-1 rounded hover:bg-amber-100 dark:hover:bg-amber-900/60"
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
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {mode === 'cloud'
                ? 'Data tersimpan aman di akun cloud Anda'
                : 'Menampilkan data contoh & catatan lokal Anda'}
            </p>
            <div
              className="flex items-center gap-1 p-1 bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-xl"
              role="group"
              aria-label="Filter rentang waktu"
            >
              {(
                [
                  { id: '1m', label: '30 Hari' },
                  { id: '3m', label: '3 Bulan' },
                  { id: 'all', label: 'Semua' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriod(p.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    period === p.id
                      ? 'bg-[#0F766E] text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Active View Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-[1360px] w-full mx-auto">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse"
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
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white/95 dark:bg-[#111923]/95 backdrop-blur-sm border-t border-slate-200 dark:border-slate-800 grid grid-cols-5"
      >
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active
                  ? 'text-[#0F766E] dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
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
            className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shadow-lg"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
