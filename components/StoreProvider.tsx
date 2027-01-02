'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useFirebaseAuth } from './FirebaseProvider';
import type { User } from 'firebase/auth';
import {
  BLUEPRINT_LIMITS,
  type BudgetItem,
  type Category,
  type GoalItem,
  type TransactionItem,
  type TransferItem,
  type WealthData,
} from '@/lib/types';
import {
  createCompactCloudSeedTransactions,
  createSeedBudgets,
  createSeedGoals,
  createSeedTransactions,
  createSeedWealth,
} from '@/lib/seed-data';
import {
  MAIN_ACCOUNT,
  accountOf,
  emptyWealth,
  pocketIdOf,
  pocketRef,
  plannedFor,
  readWealth,
  saveAccount as withAccount,
  type AccountInput,
} from '@/lib/accounts';
import {
  activeBudgets,
  categoryBook,
  ownBudgetId,
  saveCategory as withCategory,
  withCurrentCategory,
  type CategoryBook,
  type CategoryInput,
} from '@/lib/categories';
import {
  emptyData,
  hasDemo,
  idsOf,
  isBlank,
  mergeData,
  readBackup,
  sampleIdOf,
  withoutCopied,
  withoutDemo,
  writeBackup,
  type Backup,
  type UserData,
} from '@/lib/backup';
import { cleanAmount, cleanDate, cleanText, cleanTime, cleanTransaction, type TransactionInput } from '@/lib/clean';
import { getCurrentMonthKey, getTodayDateStr } from '@/lib/finance-utils';
import { forgetAdvice } from '@/lib/money-advice';
import { listPhotoIds, photoToUrl, putPhoto, removePhoto, urlToPhoto } from '@/lib/photos';
import { CloudError, Sync, type CloudProblem, type CloudProfile, type SyncView } from '@/lib/sync';
import { applyChanges, diffData, diffWealth, type Change } from '@/lib/sync-data';
import { browserStore } from '@/lib/sync-device';

// Awalan lama "sakujelas" dipertahankan agar catatan lokal pengguna tidak hilang
const LOCAL_TX_KEY = 'sakujelas_local_transactions_v1';
const LOCAL_BUDGET_KEY = 'sakujelas_local_budgets_v1';
const LOCAL_GOAL_KEY = 'sakujelas_local_goals_v1';
const LOCAL_PROFILE_KEY = 'cuanchill_profile';
const LOCAL_WEALTH_KEY = 'cuanchill_wealth_v1_local';
/** Salinan daftar akun pengguna Google dari versi lama aplikasi, sebelum ada `lib/sync.ts` */
const oldWealthKey = (uid: string) => `cuanchill_wealth_v1_${uid}`;
/** Id catatan perangkat yang sudah pernah disalin ke akun Google itu */
const copiedKey = (uid: string) => `cuanchill_copied_${uid}`;
const LOCAL_OWNER = 'demo-local';

/** undefined: foto tidak diubah, null: dihapus, Blob: foto baru */
export type PhotoChange = Blob | null | undefined;
export type TransferInput = Omit<TransferItem, 'id'>;
export type GoalInput = Pick<GoalItem, 'name' | 'targetAmount' | 'deadline' | 'color'>;

/** `joinedAt`: tanggal akun dibuat, atau tanggal pertama kali memakai aplikasi tanpa akun */
export type UserProfile = CloudProfile;

/** `transactions` dan `budgets` di sini sudah memakai kategori yang berlaku sekarang. */
interface StoreContextValue extends UserData {
  categories: CategoryBook;
  /** Id baru menambah kategori, id yang sudah ada mengubahnya */
  saveCategory: (id: Category, input: CategoryInput) => void;
  /** Catatannya pindah ke `into`, batas anggarannya ikut dihapus */
  deleteCategory: (id: Category, into: Category) => Promise<void>;
  restoreCategory: (id: Category) => void;
  mode: 'local' | 'cloud';
  loading: boolean;
  syncError: string | null;
  /** Ada data contoh di antara catatan */
  demo: boolean;
  /** Belum ada catatan, akun, anggaran, kantong, atau aset. Di akun Google baru pasti setelah isinya terbaca. */
  blank: boolean;
  profile: UserProfile;
  saveUsername: (username: string) => Promise<void>;
  /** Akun, transfer, dan aset ikut tersimpan di akun Google, bukan hanya di perangkat ini */
  wealthSynced: boolean;
  /** Perubahan yang sudah aman di perangkat ini tetapi belum sampai ke akun Google */
  pending: number;
  /** Kenapa belum sampai; null bila sedang dikirim */
  syncProblem: CloudProblem | null;
  /** Keluar dari akun Google. Salinan di perangkat ini dihapus kecuali masih ada yang belum terkirim. */
  leaveAccount: () => Promise<void>;
  saveWealth: (next: WealthData) => void;
  saveAccount: (input: AccountInput, id?: string) => void;
  deleteAccount: (id: string) => void;
  /** `settles`: uangnya sudah ada di kantong, jadi bagian yang belum punya akun asal berkurang sebesar itu */
  saveTransfer: (input: TransferInput, id?: string, settles?: boolean) => void;
  deleteTransfer: (id: string) => void;
  /** Id transaksi yang punya foto di perangkat ini; angkanya berubah saat fotonya diganti */
  photos: Record<string, number>;
  addTransaction: (input: TransactionInput, photo?: PhotoChange) => Promise<void>;
  updateTransaction: (id: string, input: Partial<TransactionInput>, photo?: PhotoChange) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  upsertBudget: (category: Category, limitAmount: number, month?: string) => Promise<void>;
  deleteBudget: (category: Category) => Promise<void>;
  /** `first`: isi pertama yang diambil dari sebuah akun */
  addGoal: (input: GoalInput, first?: Omit<TransferInput, 'to'>) => Promise<void>;
  /** Isinya kembali ke akun `into` */
  deleteGoal: (id: string, into?: string) => Promise<void>;
  /** 'empty' menghapus semua catatan, 'demo' menggantinya dengan data contoh */
  resetData: (to: 'empty' | 'demo') => Promise<void>;
  exportBackup: () => Promise<string>;
  readBackupFile: (text: string) => Backup;
  importBackup: (backup: Backup, how: 'merge' | 'replace') => Promise<void>;
  /** Jumlah catatan sendiri yang masih tertinggal di perangkat saat memakai akun Google */
  deviceCount: number;
  copyDeviceData: () => Promise<void>;
  clearSyncError: () => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
}

const toTransfer = (input: TransferInput, id = makeId('tf')): TransferItem => ({
  id,
  from: input.from,
  to: input.to,
  amount: Math.max(1, cleanAmount(input.amount)),
  date: cleanDate(input.date) ?? getTodayDateStr(),
  time: cleanTime(input.time),
  notes: cleanText(input.notes, BLUEPRINT_LIMITS.notesMax),
  ...(input.settles && pocketIdOf(input.to) ? { settles: true as const } : {}),
});

function sortTx(items: TransactionItem[]): TransactionItem[] {
  return [...items].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
}

/* ---------- Penyimpanan perangkat ---------- */

function readLocal(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** false bila penyimpanan penuh atau diblokir: perubahannya hanya terlihat sampai halaman ditutup. */
function writeLocal(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
const STORAGE_FULL =
  'Penyimpanan browser penuh atau diblokir, jadi perubahan ini hilang saat halaman ditutup. Unduh cadangan di halaman Profil.';

function loadList<T>(key: string, fallback: () => T[]): T[] {
  const saved = readLocal(key);
  if (Array.isArray(saved)) return saved as T[];
  const initial = fallback();
  writeLocal(key, initial);
  return initial;
}

function loadDevice(): UserData {
  const transactions = sortTx(loadList(LOCAL_TX_KEY, () => createSeedTransactions(LOCAL_OWNER)));
  return {
    transactions,
    budgets: loadList(LOCAL_BUDGET_KEY, () => createSeedBudgets(LOCAL_OWNER)),
    goals: loadList(LOCAL_GOAL_KEY, () => createSeedGoals(LOCAL_OWNER)),
    // Akun contoh hanya untuk yang masih memakai data contoh, bukan untuk catatan sendiri
    wealth: readWealth(readLocal(LOCAL_WEALTH_KEY)) ?? (hasDemo(transactions) ? createSeedWealth() : emptyWealth()),
  };
}

const loadCopied = (uid: string): string[] => {
  const saved = readLocal(copiedKey(uid));
  return Array.isArray(saved) ? saved.map(String) : [];
};
/** Catatan sendiri di perangkat ini yang belum pernah disalin ke akun Google itu. */
const loadUncopied = (uid: string): UserData => withoutCopied(withoutDemo(loadDevice()), new Set(loadCopied(uid)));

/** Menyimpan bagian yang berubah saja. false bila penyimpanannya penuh atau diblokir. */
function saveDevice(prev: UserData, next: UserData): boolean {
  const saved = [
    prev.transactions === next.transactions || writeLocal(LOCAL_TX_KEY, next.transactions),
    prev.budgets === next.budgets || writeLocal(LOCAL_BUDGET_KEY, next.budgets),
    prev.goals === next.goals || writeLocal(LOCAL_GOAL_KEY, next.goals),
    prev.wealth === next.wealth || writeLocal(LOCAL_WEALTH_KEY, { ...next.wealth, savedAt: Date.now() }),
  ];
  return !saved.includes(false);
}

function loadLocalProfile(transactions: TransactionItem[]): UserProfile {
  const saved = readLocal(LOCAL_PROFILE_KEY) as Partial<UserProfile> | null;
  if (saved?.joinedAt) return { username: saved.username ?? '', joinedAt: saved.joinedAt };
  // Pengguna lama: waktu catatan pertama terbaca dari id-nya
  const first = Math.min(Date.now(), ...transactions.map((t) => Number(/^tx-(\d{13})-/.exec(t.id)?.[1] ?? Infinity)));
  const profile = { username: saved?.username ?? '', joinedAt: getTodayDateStr(new Date(first)) };
  writeLocal(LOCAL_PROFILE_KEY, profile);
  return profile;
}

/* ---------- Akun Google ---------- */

const accountProfile = (user: User): UserProfile => ({
  username: cleanText(user.displayName || user.email?.split('@')[0], BLUEPRINT_LIMITS.usernameMax) || 'Pengguna',
  joinedAt: getTodayDateStr(new Date(user.metadata.creationTime ?? Date.now())),
});

/** Sebab yang perlu diketahui pengguna; antrean yang menunggu internet cukup ditulis di bawah judul halaman. */
function syncMessage({ ready, problem, pending, refused }: SyncView): string | null {
  if (!ready && problem) {
    const later = 'Yang Anda catat sekarang tersimpan di perangkat ini dan dikirim otomatis nanti.';
    if (problem === 'quota') return `Kuota harian penyimpanan cloud sudah habis, jadi catatan di akun Google Anda belum bisa dimuat. ${later}`;
    if (problem === 'offline') return `Tidak ada koneksi internet, jadi catatan di akun Google Anda belum bisa dimuat. ${later}`;
    return `Catatan di akun Google Anda belum bisa dimuat dan akan dicoba lagi otomatis. ${later}`;
  }
  if (refused) {
    return `${refused} perubahan ditolak oleh akun Google dan hanya ada di perangkat ini. Unduh cadangan di halaman Profil supaya tidak hilang.`;
  }
  if (problem === 'quota' && pending) {
    return `Kuota harian penyimpanan cloud sudah habis. ${pending} perubahan aman di perangkat ini dan dikirim otomatis setelah kuotanya pulih besok.`;
  }
  return null;
}

/** Waktu paling lama menunggu kiriman terakhir saat pengguna keluar */
const LEAVE_WAIT = 4_000;

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady, logOut } = useFirebaseAuth();
  const uid = user?.uid ?? null;

  const [data, setData] = useState<UserData>(emptyData);
  /** Isi terbaru, supaya dua perubahan beruntun tidak saling menimpa sebelum layar digambar ulang */
  const latest = useRef(data);
  const unsorted = useRef(data.transactions);
  const show = useCallback((next: UserData) => {
    const prev = latest.current;
    // Daftar yang sama tidak diurutkan ulang, supaya layar tidak digambar ulang tanpa perubahan
    const known = next.transactions === unsorted.current || next.transactions === prev.transactions;
    if (!known) unsorted.current = next.transactions;
    latest.current = { ...next, transactions: known ? prev.transactions : sortTx(next.transactions) };
    setData(latest.current);
  }, []);
  const { transactions, budgets, goals, wealth } = data;

  const sync = useRef<Sync | null>(null);
  const [view, setView] = useState<SyncView | null>(null);
  const [profile, setProfile] = useState<UserProfile>({ username: '', joinedAt: '' });
  const [deviceIds, setDeviceIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [photos, setPhotos] = useState<Record<string, number>>({});

  const mode: 'local' | 'cloud' = uid ? 'cloud' : 'local';

  useEffect(() => {
    let active = true;
    void listPhotoIds().then((ids) => {
      if (active) setPhotos((prev) => ({ ...Object.fromEntries(ids.map((id) => [id, 1])), ...prev }));
    });
    return () => {
      active = false;
    };
  }, []);

  /** Transaksinya sudah tersimpan saat ini dipanggil, jadi kegagalan foto cukup diberitahukan. */
  const changePhoto = useCallback(async (id: string, photo: PhotoChange) => {
    if (photo === undefined) return;
    try {
      if (photo) await putPhoto(id, photo);
      else await removePhoto(id);
      setPhotos((prev) => {
        const next = { ...prev };
        if (photo) next[id] = (prev[id] ?? 0) + 1;
        else delete next[id];
        return next;
      });
    } catch {
      if (photo) setError('Transaksi tersimpan, tetapi fotonya tidak bisa disimpan di perangkat ini.');
    }
  }, []);

  /* ---------- Tanpa akun: catatan di perangkat ---------- */

  useEffect(() => {
    if (!authReady || uid) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const device = loadDevice();
      setError(null);
      setView(null);
      show(device);
      setProfile(loadLocalProfile(device.transactions));
      setDeviceIds([]);
      setLoading(false);
    });
    // Tab lain yang menyimpan harus terlihat di sini; tanpa ini, simpanan berikutnya menimpa catatannya
    const keys = [LOCAL_TX_KEY, LOCAL_BUDGET_KEY, LOCAL_GOAL_KEY, LOCAL_WEALTH_KEY];
    const onStorage = (e: StorageEvent) => {
      if (e.key && keys.includes(e.key) && e.newValue !== null) show(loadDevice());
    };
    window.addEventListener('storage', onStorage);
    return () => {
      active = false;
      window.removeEventListener('storage', onStorage);
    };
  }, [authReady, uid, show]);

  /* ---------- Akun Google: salinan di perangkat yang disamakan dengan cloud ---------- */

  useEffect(() => {
    if (!authReady || !user) return;
    const store = browserStore(user.uid);
    const fallback = accountProfile(user);
    const lockName = `cuanchill-${user.uid}`;
    const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(lockName);
    const engine = new Sync({
      store,
      cloud: async () => {
        const { createCloud } = await import('@/lib/sync-cloud').catch(() => {
          throw new CloudError('offline');
        });
        return createCloud(user, fallback);
      },
      onView: (next) => {
        show(next.data);
        setView(next);
        if (next.profile) setProfile(next.profile);
        if (next.ready || next.problem) setLoading(false);
      },
      onStored: () => tabs?.postMessage(null),
      inherit: (cloudSavedAt) => {
        const old = readLocal(oldWealthKey(user.uid)) as { savedAt?: number } | null;
        const mine = readWealth(old);
        return mine && (Number(old?.savedAt) || 1) > cloudSavedAt ? [{ do: 'overlayWealth', wealth: mine }] : [];
      },
      lock: navigator.locks ? async (job) => await navigator.locks.request(lockName, job) : undefined,
      online: () => navigator.onLine,
      today: getTodayDateStr,
      makeKey: () => crypto.randomUUID().slice(0, 13),
    });
    sync.current = engine;

    const wake = () => {
      if (document.visibilityState === 'visible') void engine.sync();
    };
    const warn = (e: BeforeUnloadEvent) => {
      if (!store.lasting() && engine.view().pending) e.preventDefault();
    };
    if (tabs) tabs.onmessage = () => void engine.reload();
    window.addEventListener('online', wake);
    window.addEventListener('beforeunload', warn);
    document.addEventListener('visibilitychange', wake);

    void Promise.resolve().then(() => {
      if (sync.current !== engine) return;
      setError(null);
      setLoading(true);
      // Catatan pengguna sebelumnya tidak boleh sempat terlihat
      setView(null);
      show(emptyData());
      setProfile(fallback);
      setDeviceIds(loadUncopied(user.uid).transactions.map((t) => t.id));
      void engine.start().then(() => {
        // Isinya sudah diambil alih; bila belum, kuncinya masih dibutuhkan saat dibuka berikutnya
        if (engine.view().ready && store.lasting()) window.localStorage.removeItem(oldWealthKey(user.uid));
      });
    });

    return () => {
      sync.current = null;
      engine.stop();
      tabs?.close();
      window.removeEventListener('online', wake);
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [authReady, user, show]);

  const leaveAccount = useCallback(async () => {
    const engine = sync.current;
    if (engine) {
      const late = new Promise<void>((done) => setTimeout(done, LEAVE_WAIT));
      if (engine.view().pending) await Promise.race([engine.sync(), late]);
      await Promise.race([engine.leave(), late]);
    }
    await logOut();
  }, [logOut]);

  /** Selesai begitu perubahannya tersimpan di perangkat ini, dengan atau tanpa internet. */
  const save = useCallback(
    async (changes: Change[]) => {
      setError(null);
      if (sync.current) return sync.current.commit(changes);
      const prev = latest.current;
      show(applyChanges(prev, changes));
      if (!saveDevice(prev, latest.current)) setError(STORAGE_FULL);
    },
    [show]
  );
  const owner = uid ?? LOCAL_OWNER;

  /* ---------- Transaksi ---------- */

  const addTransaction = useCallback(
    async (input: TransactionInput, photo?: PhotoChange) => {
      const item = cleanTransaction(makeId('tx'), owner, input);
      await save([{ do: 'putTransaction', item }]);
      if (photo) await changePhoto(item.id, photo);
    },
    [owner, save, changePhoto]
  );

  const updateTransaction = useCallback(
    async (id: string, input: Partial<TransactionInput>, photo?: PhotoChange) => {
      const existing = latest.current.transactions.find((t) => t.id === id);
      if (!existing) return;
      // Form selalu mengirim lat, lng, region, dan accountId; undefined berarti dihapus pengguna
      const item = cleanTransaction(id, existing.ownerId, { ...existing, ...input });
      await save([{ do: 'putTransaction', item }]);
      await changePhoto(id, photo);
    },
    [save, changePhoto]
  );

  /** Catatan perangkat yang sudah ada di akun Google, lalu dihapus dari sana, tidak ditawarkan lagi. */
  const markCopied = useCallback(
    (ids: string[]) => {
      if (!uid || ids.length === 0) return;
      writeLocal(copiedKey(uid), [...new Set([...loadCopied(uid), ...ids])]);
      const copied = new Set(ids);
      setDeviceIds((prev) => prev.filter((id) => !copied.has(id)));
    },
    [uid]
  );

  const deleteTransaction = useCallback(
    async (id: string) => {
      if (deviceIds.includes(id)) markCopied([id]);
      await save([{ do: 'dropTransaction', id }]);
      if (photos[id]) await changePhoto(id, null);
    },
    [deviceIds, markCopied, save, photos, changePhoto]
  );

  /* ---------- Anggaran dan kantong ---------- */

  const upsertBudget = useCallback(
    (category: Category, limitAmount: number, month = getCurrentMonthKey()) =>
      save([
        {
          do: 'putBudget',
          item: {
            id: ownBudgetId(category, month) ?? makeId('bgt'),
            ownerId: owner,
            category,
            limitAmount: Math.max(1, cleanAmount(limitAmount)),
            month,
          },
        },
      ]),
    [owner, save]
  );

  // Batas terbawa dari bulan ke bulan, jadi semua bulannya dihapus supaya batas lama tidak muncul lagi
  const deleteBudget = useCallback((category: Category) => save([{ do: 'dropBudgetsOf', category }]), [save]);

  const addGoal = useCallback<StoreContextValue['addGoal']>(
    (input, first) => {
      const item: GoalItem = {
        id: makeId('goal'),
        ownerId: owner,
        name: cleanText(input.name, BLUEPRINT_LIMITS.goalNameMax) || 'Tabungan Baru',
        targetAmount: Math.max(1, cleanAmount(input.targetAmount)),
        currentAmount: 0,
        deadline: cleanDate(input.deadline) ?? '',
        color: input.color,
      };
      return save([
        { do: 'putGoal', item },
        ...(first ? [{ do: 'putTransfer' as const, item: toTransfer({ ...first, to: pocketRef(item.id) }) }] : []),
      ]);
    },
    [owner, save]
  );

  const deleteGoal = useCallback(
    (id: string, into?: string) =>
      save([
        ...plannedFor(latest.current.wealth.transfers, id, getTodayDateStr()).map((t) => ({ do: 'dropTransfer' as const, id: t.id })),
        { do: 'dropGoal', id, into },
      ]),
    [save]
  );

  /* ---------- Akun, transfer, aset, kategori ---------- */

  // `next` dibuat dari daftar yang sedang tampil, jadi selisihnya juga dihitung dari sana
  const saveWealth = useCallback((next: WealthData) => void save(diffWealth(wealth, next)), [wealth, save]);

  const saveAccount = useCallback(
    (input: AccountInput, id?: string) => {
      const accountId = id ?? `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const now = latest.current;
      void save(diffWealth(now.wealth, withAccount(now.wealth, now.transactions, getTodayDateStr(), accountId, input)));
    },
    [save]
  );

  const deleteAccount = useCallback((id: string) => void save([{ do: 'dropAccount', id }]), [save]);

  const saveTransfer = useCallback(
    (input: TransferInput, id?: string, settles = false) => {
      const old = latest.current.wealth.transfers.find((t) => t.id === id);
      const item = toTransfer({ ...input, settles: settles || (old?.settles && old.to === input.to) || undefined }, id);
      const goal = settles && pocketIdOf(item.to);
      void save([
        { do: 'putTransfer', item },
        ...(goal ? [{ do: 'fillGoal' as const, id: goal, amount: -item.amount }] : []),
      ]);
    },
    [save]
  );

  const deleteTransfer = useCallback(
    (id: string) => {
      const old = latest.current.wealth.transfers.find((t) => t.id === id);
      const goal = old?.settles && pocketIdOf(old.to);
      // Uangnya ada di kantong sebelum akun asalnya dicatat, jadi tetap di sana
      void save([
        { do: 'dropTransfer', id },
        ...(goal ? [{ do: 'fillGoal' as const, id: goal, amount: old.amount }] : []),
      ]);
    },
    [save]
  );

  const saveCategory = useCallback(
    (id: Category, input: CategoryInput) => {
      const now = latest.current.wealth;
      void save(diffWealth(now, { ...now, categories: withCategory(now.categories, id, input) }));
    },
    [save]
  );

  const deleteCategory = useCallback(
    (id: Category, into: Category) =>
      save([
        { do: 'dropBudgetsOf', category: id },
        { do: 'dropCategory', id, into },
      ]),
    [save]
  );

  const restoreCategory = useCallback((id: Category) => void save([{ do: 'restoreCategory', id }]), [save]);

  /* ---------- Profil dan seluruh data ---------- */

  const saveUsername = useCallback(
    async (value: string) => {
      const username = cleanText(value, BLUEPRINT_LIMITS.usernameMax);
      if (sync.current) return save([{ do: 'rename', username: username || 'Pengguna' }]);
      writeLocal(LOCAL_PROFILE_KEY, { ...profile, username });
      setProfile((prev) => ({ ...prev, username }));
    },
    [profile, save]
  );

  /** Mengganti seluruh catatan sekaligus, di cloud hanya bagian yang berbeda. */
  const replaceAll = useCallback(
    async (next: UserData, wealth: 'merge' | 'replace') => {
      const prev = latest.current;
      const kept = new Set(next.transactions.map((t) => t.id));
      markCopied(prev.transactions.filter((t) => !kept.has(t.id) && deviceIds.includes(t.id)).map((t) => t.id));
      await save(diffData(prev, next, wealth));
      for (const t of prev.transactions) if (!kept.has(t.id) && photos[t.id]) await changePhoto(t.id, null);
    },
    [deviceIds, markCopied, photos, changePhoto, save]
  );

  const resetData = useCallback(
    async (to: 'empty' | 'demo') => {
      forgetAdvice(uid);
      if (to === 'empty') return replaceAll(emptyData(), 'replace');
      if (!uid) {
        return replaceAll(
          {
            transactions: createSeedTransactions(LOCAL_OWNER),
            budgets: createSeedBudgets(LOCAL_OWNER),
            goals: createSeedGoals(LOCAL_OWNER),
            wealth: createSeedWealth(),
          },
          'replace'
        );
      }
      // Di cloud contohnya sedikit saja supaya hemat kuota
      return replaceAll(
        {
          ...emptyData(),
          transactions: createCompactCloudSeedTransactions(uid),
          budgets: createSeedBudgets(uid).slice(0, 5),
        },
        'replace'
      );
    },
    [uid, replaceAll]
  );

  const exportBackup = useCallback(async () => {
    const saved: Record<string, string> = {};
    for (const { id } of transactions) {
      const url = photos[id] ? await photoToUrl(id) : null;
      if (url) saved[id] = url;
    }
    return writeBackup(data, { exportedAt: new Date().toISOString(), username: profile.username, photos: saved });
  }, [data, transactions, photos, profile.username]);

  const readBackupFile = useCallback((text: string) => readBackup(text, owner), [owner]);

  const importBackup = useCallback(
    async (backup: Backup, how: 'merge' | 'replace') => {
      const now = latest.current;
      const { transactions, budgets, goals, wealth } = backup;
      await replaceAll(how === 'merge' ? mergeData(now, backup) : { transactions, budgets, goals, wealth }, how);
      // Fotonya tidak ikut tersinkron, jadi catatan yang sudah ada pun bisa kehilangan fotonya
      for (const { id } of backup.transactions) {
        if (backup.photos[id] && (how === 'replace' || !photos[id])) await changePhoto(id, urlToPhoto(backup.photos[id]));
      }
    },
    [replaceAll, photos, changePhoto]
  );

  const copyDeviceData = useCallback(async () => {
    if (!uid) return;
    const own = loadUncopied(uid);
    const mine = <T extends { ownerId: string }>(items: T[]) => items.map((item) => ({ ...item, ownerId: uid }));
    await replaceAll(
      mergeData(latest.current, {
        ...own,
        transactions: mine(own.transactions),
        budgets: mine(own.budgets),
        goals: mine(own.goals),
      }),
      'merge'
    );
    for (const { id } of own.transactions) {
      const sample = sampleIdOf(id);
      const url = sample && photos[sample] && !photos[id] ? await photoToUrl(sample) : null;
      if (url) await changePhoto(id, urlToPhoto(url));
    }
    markCopied(idsOf(own));
  }, [uid, replaceAll, photos, changePhoto, markCopied]);

  const syncText = view && syncMessage(view);
  const syncError = error ?? (syncText === dismissed ? null : syncText);
  const clearSyncError = useCallback(() => {
    setError(null);
    setDismissed(syncText);
  }, [syncText]);
  const wealthSynced = view?.wealthSynced ?? false;
  const pending = view?.pending ?? 0;
  const syncProblem = view?.problem ?? null;
  const demo = useMemo(() => hasDemo(transactions), [transactions]);
  // Sebelum isi akun Google terbaca, daftar yang kosong belum tentu kosong
  const known = !uid || view?.ready === true;
  const blank = known && isBlank(data);
  const categories = useMemo(() => categoryBook(wealth.categories), [wealth.categories]);
  const shownTransactions = useMemo(() => withCurrentCategory(transactions, categories), [transactions, categories]);
  const shownBudgets = useMemo(() => activeBudgets(budgets, categories), [budgets, categories]);
  const deviceCount = useMemo(() => {
    if (!known) return 0;
    const ids = new Set(transactions.map((t) => t.id));
    return deviceIds.filter((id) => !ids.has(id)).length;
  }, [known, deviceIds, transactions]);

  const value = useMemo<StoreContextValue>(
    () => ({
      mode,
      loading,
      syncError,
      transactions: shownTransactions,
      budgets: shownBudgets,
      categories,
      saveCategory,
      deleteCategory,
      restoreCategory,
      goals,
      wealth,
      demo,
      blank,
      profile,
      saveUsername,
      wealthSynced,
      pending,
      syncProblem,
      leaveAccount,
      saveWealth,
      saveAccount,
      deleteAccount,
      saveTransfer,
      deleteTransfer,
      photos,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      upsertBudget,
      deleteBudget,
      addGoal,
      deleteGoal,
      resetData,
      exportBackup,
      readBackupFile,
      importBackup,
      deviceCount,
      copyDeviceData,
      clearSyncError,
    }),
    [
      mode,
      loading,
      syncError,
      shownTransactions,
      shownBudgets,
      categories,
      saveCategory,
      deleteCategory,
      restoreCategory,
      goals,
      wealth,
      demo,
      blank,
      profile,
      saveUsername,
      wealthSynced,
      pending,
      syncProblem,
      leaveAccount,
      saveWealth,
      saveAccount,
      deleteAccount,
      saveTransfer,
      deleteTransfer,
      photos,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      upsertBudget,
      deleteBudget,
      addGoal,
      deleteGoal,
      resetData,
      exportBackup,
      readBackupFile,
      importBackup,
      deviceCount,
      copyDeviceData,
      clearSyncError,
    ]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

/** Nama akun sebuah catatan; null selama pengguna hanya punya satu akun, karena namanya tidak memberi tahu apa-apa. */
export function useAccountName(): (tx: Pick<TransactionItem, 'accountId'>) => string | null {
  const { accounts } = useStore().wealth;
  return useCallback((tx) => (accounts.length > 1 ? (accountOf(tx, accounts)?.name ?? null) : null), [accounts]);
}

export { MAIN_ACCOUNT };
