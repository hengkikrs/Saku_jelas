'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import { useFirebaseAuth } from './FirebaseProvider';
import {
  BLUEPRINT_LIMITS,
  type BudgetItem,
  type Category,
  type GoalColor,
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
  readWealth,
  removeAccount,
  saveAccount as withAccount,
  sortTransfers,
  type AccountInput,
} from '@/lib/accounts';
import {
  activeBudgets,
  budgetCategory,
  categoryBook,
  cloudCategory,
  ownBudgetId,
  removeCategory,
  restoreCategory as withRestored,
  saveCategory as withCategory,
  withCurrentCategory,
  type CategoryBook,
  type CategoryInput,
} from '@/lib/categories';
import { emptyData, hasDemo, mergeData, readBackup, withoutDemo, writeBackup, type Backup, type UserData } from '@/lib/backup';
import { cleanAmount, cleanDate, cleanText, cleanTime, cleanTransaction, type TransactionInput } from '@/lib/clean';
import { getCurrentMonthKey, getTodayDateStr } from '@/lib/finance-utils';
import { decodeLocation, encodeLocation } from '@/lib/geo';
import { forgetAdvice } from '@/lib/money-advice';
import { listPhotoIds, photoToUrl, putPhoto, removePhoto, urlToPhoto } from '@/lib/photos';

// Awalan lama "sakujelas" dipertahankan agar catatan lokal pengguna tidak hilang
const LOCAL_TX_KEY = 'sakujelas_local_transactions_v1';
const LOCAL_BUDGET_KEY = 'sakujelas_local_budgets_v1';
const LOCAL_GOAL_KEY = 'sakujelas_local_goals_v1';
const LOCAL_PROFILE_KEY = 'cuanchill_profile';
// Akun, transfer, aset, dan utang selalu punya salinan di perangkat, lihat `users/{uid}/wealth/data`
const wealthKey = (uid: string | null) => `cuanchill_wealth_v1_${uid ?? 'local'}`;
const LOCAL_OWNER = 'demo-local';
/** Batas Firestore 500 operasi per batch */
const BATCH_SIZE = 400;

/** undefined: foto tidak diubah, null: dihapus, Blob: foto baru */
export type PhotoChange = Blob | null | undefined;
export type TransferInput = Omit<TransferItem, 'id'>;

export interface UserProfile {
  username: string;
  /** Tanggal akun dibuat, atau tanggal pertama kali memakai aplikasi tanpa akun */
  joinedAt: string;
}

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
  profile: UserProfile;
  saveUsername: (username: string) => Promise<void>;
  /** Akun, transfer, dan aset ikut tersimpan di akun Google, bukan hanya di perangkat ini */
  wealthSynced: boolean;
  saveWealth: (next: WealthData) => void;
  saveAccount: (input: AccountInput, id?: string) => void;
  deleteAccount: (id: string) => void;
  saveTransfer: (input: TransferInput, id?: string) => void;
  deleteTransfer: (id: string) => void;
  /** Id transaksi yang punya foto di perangkat ini; angkanya berubah saat fotonya diganti */
  photos: Record<string, number>;
  addTransaction: (input: TransactionInput, photo?: PhotoChange) => Promise<void>;
  updateTransaction: (id: string, input: Partial<TransactionInput>, photo?: PhotoChange) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  upsertBudget: (category: Category, limitAmount: number, month?: string) => Promise<void>;
  deleteBudget: (category: Category) => Promise<void>;
  addGoal: (input: {
    name: string;
    targetAmount: number;
    currentAmount: number;
    deadline: string;
    color: GoalColor;
  }) => Promise<void>;
  updateGoalAmount: (id: string, currentAmount: number) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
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

/** `savedAt` 0 berarti belum pernah disimpan di perangkat ini. */
function loadWealth(uid: string | null): { wealth: WealthData; savedAt: number } {
  const raw = readLocal(wealthKey(uid)) as { savedAt?: number } | null;
  const wealth = readWealth(raw);
  if (wealth) return { wealth, savedAt: Number(raw?.savedAt) || 1 };
  return { wealth: uid ? emptyWealth() : createSeedWealth(), savedAt: 0 };
}

function loadDevice(): UserData {
  const transactions = sortTx(loadList(LOCAL_TX_KEY, () => createSeedTransactions(LOCAL_OWNER)));
  const { wealth, savedAt } = loadWealth(null);
  return {
    transactions,
    budgets: loadList(LOCAL_BUDGET_KEY, () => createSeedBudgets(LOCAL_OWNER)),
    goals: loadList(LOCAL_GOAL_KEY, () => createSeedGoals(LOCAL_OWNER)),
    // Akun contoh hanya untuk yang masih memakai data contoh, bukan untuk catatan sendiri
    wealth: savedAt === 0 && !hasDemo(transactions) ? emptyWealth() : wealth,
  };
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

/* ---------- Bentuk dokumen Firestore ---------- */

const txFields = (t: TransactionItem) => ({
  title: t.title,
  merchant: t.merchant,
  type: t.type,
  amount: t.amount,
  category: cloudCategory(t.category).category,
  paymentMethod: t.paymentMethod,
  location: encodeLocation(t.location, t.lat, t.lng, t.region, t.accountId, cloudCategory(t.category).own),
  district: t.district,
  date: t.date,
  time: t.time,
  notes: t.notes,
  receiptSource: t.receiptSource,
  itemsSummary: t.itemsSummary,
});
const budgetFields = (b: BudgetItem) => ({
  category: cloudCategory(b.category).category,
  limitAmount: b.limitAmount,
  month: b.month,
});
const goalFields = (g: GoalItem) => ({
  name: g.name,
  targetAmount: g.targetAmount,
  currentAmount: g.currentAmount,
  deadline: g.deadline,
  color: g.color,
});

/** Semua dokumen satu koleksi; tanpa ini saldo salah begitu catatan melewati satu halaman. */
async function fetchAll(path: string, uid: string): Promise<QueryDocumentSnapshot<DocumentData>[]> {
  const PAGE = 500;
  const all: QueryDocumentSnapshot<DocumentData>[] = [];
  for (;;) {
    const last = all[all.length - 1];
    const page = await getDocs(
      query(
        collection(db, path),
        where('ownerId', '==', uid),
        orderBy(documentId()),
        ...(last ? [startAfter(last)] : []),
        limit(PAGE)
      )
    ).catch((e) => handleFirestoreError(e, OperationType.LIST, path));
    all.push(...page.docs);
    if (page.docs.length < PAGE) return all;
  }
}

type Write = (batch: ReturnType<typeof writeBatch>) => void;

/** Perubahan yang membuat koleksi di cloud sama dengan `next`; yang baru ditulis lebih dulu daripada yang dihapus. */
function diffCollection<T extends { id: string }>(
  path: string,
  uid: string,
  prev: T[],
  next: T[],
  fields: (item: T) => Record<string, unknown>
): { writes: Write[]; deletes: Write[] } {
  const before = new Map(prev.map((item) => [item.id, item]));
  const writes: Write[] = [];
  for (const item of next) {
    const ref = doc(db, path, item.id);
    const old = before.get(item.id);
    if (!old) {
      writes.push((b) =>
        b.set(ref, { ownerId: uid, ...fields(item), createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      );
    } else if (JSON.stringify(fields(old)) !== JSON.stringify(fields(item))) {
      writes.push((b) => b.update(ref, { ...fields(item), updatedAt: serverTimestamp() }));
    }
  }
  const kept = new Set(next.map((item) => item.id));
  const deletes = prev.filter((item) => !kept.has(item.id)).map(({ id }): Write => (b) => b.delete(doc(db, path, id)));
  return { writes, deletes };
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady } = useFirebaseAuth();
  const uid = user?.uid ?? null;

  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [budgets, setBudgets] = useState<BudgetItem[]>([]);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [wealth, setWealth] = useState<WealthData>(emptyWealth);
  /** Isi terbaru, supaya dua perubahan beruntun tidak saling menimpa sebelum layar digambar ulang */
  const wealthRef = useRef(wealth);
  const applyWealth = useCallback((next: WealthData) => {
    wealthRef.current = next;
    setWealth(next);
  }, []);
  const [wealthSynced, setWealthSynced] = useState(false);
  const [profile, setProfile] = useState<UserProfile>({ username: '', joinedAt: '' });
  const [deviceIds, setDeviceIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);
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
      if (photo) setSyncError('Transaksi tersimpan, tetapi fotonya tidak bisa disimpan di perangkat ini.');
    }
  }, []);

  // Catatan tanpa akun Google disimpan di perangkat
  const persistLocal = useCallback(
    (nextTx?: TransactionItem[], nextBudgets?: BudgetItem[], nextGoals?: GoalItem[]) => {
      if (uid) return;
      const saved = [
        !nextTx || writeLocal(LOCAL_TX_KEY, nextTx),
        !nextBudgets || writeLocal(LOCAL_BUDGET_KEY, nextBudgets),
        !nextGoals || writeLocal(LOCAL_GOAL_KEY, nextGoals),
      ];
      if (saved.includes(false)) setSyncError(STORAGE_FULL);
    },
    [uid]
  );

  const wealthOnline = useRef(false);
  const pushWealth = useCallback(async (owner: string, next: WealthData, savedAt: number) => {
    await setDoc(doc(db, `users/${owner}/wealth`, 'data'), {
      ownerId: owner,
      payload: JSON.stringify(next),
      savedAt,
      updatedAt: serverTimestamp(),
    });
  }, []);

  useEffect(() => {
    if (!authReady) return;
    let active = true;

    const loadLocalAsync = async () => {
      await Promise.resolve();
      if (!active) return;
      const device = loadDevice();
      setSyncError(null);
      setTransactions(device.transactions);
      setBudgets(device.budgets);
      setGoals(device.goals);
      applyWealth(device.wealth);
      setProfile(loadLocalProfile(device.transactions));
      setWealthSynced(false);
      setDeviceIds([]);
      wealthOnline.current = false;
      setLoading(false);
    };

    if (!uid || !user) {
      void loadLocalAsync();
      return () => {
        active = false;
      };
    }

    /** Aturan Firestore versi lama belum mengenal dokumen ini; saat ditolak, data tetap di perangkat. */
    const loadCloudWealth = async () => {
      const device = loadWealth(uid);
      let result = device.wealth;
      let online = false;
      try {
        const snap = await getDoc(doc(db, `users/${uid}/wealth`, 'data'));
        const remote = snap.exists() ? readWealth(JSON.parse(String(snap.get('payload')))) : null;
        online = true;
        if (remote && Number(snap.get('savedAt')) >= device.savedAt) {
          result = remote;
          writeLocal(wealthKey(uid), { ...remote, savedAt: Number(snap.get('savedAt')) });
        } else if (device.savedAt > 0) {
          await pushWealth(uid, device.wealth, device.savedAt);
        }
      } catch {
        online = false;
      }
      if (!active) return;
      wealthOnline.current = online;
      setWealthSynced(online);
      applyWealth(result);
    };

    const loadCloud = async () => {
      await Promise.resolve();
      if (!active) return;
      setSyncError(null);
      setLoading(true);
      // Catatan pengguna sebelumnya tidak boleh sempat terlihat
      setTransactions([]);
      setBudgets([]);
      setGoals([]);
      applyWealth(loadWealth(uid).wealth);
      setDeviceIds(withoutDemo(loadDevice()).transactions.map((t) => t.id));
      const fallbackName = cleanText(user.displayName || user.email?.split('@')[0], BLUEPRINT_LIMITS.usernameMax) || 'Pengguna';
      const createdAt = getTodayDateStr(new Date(user.metadata.creationTime ?? Date.now()));
      setProfile({ username: fallbackName, joinedAt: createdAt });
      try {
        const profileRef = doc(db, `users/${uid}/profile`, 'info');
        const profileSnap = await getDoc(profileRef).catch((e) =>
          handleFirestoreError(e, OperationType.GET, profileRef.path)
        );
        if (profileSnap.exists()) {
          const since = profileSnap.get('createdAt')?.toDate?.() as Date | undefined;
          if (active) {
            setProfile({
              username: String(profileSnap.get('displayName') || fallbackName),
              joinedAt: since ? getTodayDateStr(since) : createdAt,
            });
          }
        } else if (user.emailVerified) {
          await setDoc(profileRef, {
            ownerId: uid,
            displayName: fallbackName,
            currency: 'IDR',
            monthlyIncomeTarget: 0,
            seededDemo: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((e) => handleFirestoreError(e, OperationType.CREATE, profileRef.path));
        }

        const [txDocs, budgetDocs, goalDocs] = await Promise.all([
          fetchAll(`users/${uid}/transactions`, uid),
          fetchAll(`users/${uid}/budgets`, uid),
          fetchAll(`users/${uid}/goals`, uid),
          loadCloudWealth(),
        ]);
        if (!active) return;

        setTransactions(
          sortTx(
            txDocs.map((d) => {
              const raw = d.data();
              const { category = raw.category, ...place } = decodeLocation(String(raw.location ?? ''));
              // Kategori yang diganti lewat versi lama aplikasi lebih baru daripada titipannya
              return cleanTransaction(d.id, uid, { ...raw, ...place, category: raw.category === 'Lainnya' ? category : raw.category });
            })
          )
        );
        setBudgets(
          budgetDocs.map((d) => ({
            id: d.id,
            ownerId: uid,
            category: budgetCategory(d.id, d.get('category')),
            limitAmount: Number(d.get('limitAmount') ?? 0),
            month: String(d.get('month') ?? getCurrentMonthKey()),
          }))
        );
        setGoals(
          goalDocs.map((d) => ({
            id: d.id,
            ownerId: uid,
            name: String(d.get('name') ?? ''),
            targetAmount: Number(d.get('targetAmount') ?? 0),
            currentAmount: Number(d.get('currentAmount') ?? 0),
            deadline: String(d.get('deadline') ?? ''),
            color: d.get('color') ?? 'teal',
          }))
        );
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : String(err);
        setSyncError(
          msg.toLowerCase().includes('quota')
            ? 'Kuota harian Firestore tercapai. Kuota akan direset otomatis besok (tengah malam Pacific).'
            : 'Gagal memuat data cloud. Periksa koneksi internet Anda.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadCloud();
    return () => {
      active = false;
    };
  }, [authReady, uid, user, pushWealth, applyWealth]);

  // Tab lain yang menyimpan harus terlihat di sini; tanpa ini, simpanan berikutnya menimpa catatannya
  useEffect(() => {
    if (!authReady) return;
    const reload = () => {
      if (uid) {
        const device = loadWealth(uid);
        if (device.savedAt > 0) applyWealth(device.wealth);
        return;
      }
      const device = loadDevice();
      setTransactions(device.transactions);
      setBudgets(device.budgets);
      setGoals(device.goals);
      applyWealth(device.wealth);
    };
    const keys = uid ? [wealthKey(uid)] : [LOCAL_TX_KEY, LOCAL_BUDGET_KEY, LOCAL_GOAL_KEY, wealthKey(null)];
    const onStorage = (e: StorageEvent) => {
      if (e.key && keys.includes(e.key) && e.newValue !== null) reload();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [authReady, uid, applyWealth]);

  /* ---------- Transaksi ---------- */

  const addTransaction = useCallback(
    async (input: TransactionInput, photo?: PhotoChange) => {
      setSyncError(null);
      const item = cleanTransaction(makeId('tx'), uid ?? LOCAL_OWNER, input);
      if (uid) {
        const ref = doc(db, `users/${uid}/transactions`, item.id);
        await setDoc(ref, {
          ownerId: uid,
          ...txFields(item),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((e) => handleFirestoreError(e, OperationType.CREATE, ref.path));
      }
      setTransactions((prev) => {
        const next = sortTx([item, ...prev]);
        persistLocal(next);
        return next;
      });
      if (photo) await changePhoto(item.id, photo);
    },
    [uid, persistLocal, changePhoto]
  );

  const updateTransaction = useCallback(
    async (id: string, input: Partial<TransactionInput>, photo?: PhotoChange) => {
      setSyncError(null);
      const existing = transactions.find((t) => t.id === id);
      if (!existing) return;
      // Form selalu mengirim lat, lng, region, dan accountId; undefined berarti dihapus pengguna
      const item = cleanTransaction(id, existing.ownerId, { ...existing, ...input });
      if (uid) {
        const ref = doc(db, `users/${uid}/transactions`, id);
        await updateDoc(ref, { ...txFields(item), updatedAt: serverTimestamp() }).catch((e) =>
          handleFirestoreError(e, OperationType.UPDATE, ref.path)
        );
      }
      setTransactions((prev) => {
        const next = sortTx(prev.map((t) => (t.id === id ? item : t)));
        persistLocal(next);
        return next;
      });
      await changePhoto(id, photo);
    },
    [uid, transactions, persistLocal, changePhoto]
  );

  const deleteTransaction = useCallback(
    async (id: string) => {
      setSyncError(null);
      if (uid) {
        const ref = doc(db, `users/${uid}/transactions`, id);
        await deleteDoc(ref).catch((e) => handleFirestoreError(e, OperationType.DELETE, ref.path));
      }
      setTransactions((prev) => {
        const next = prev.filter((t) => t.id !== id);
        persistLocal(next);
        return next;
      });
      if (photos[id]) await changePhoto(id, null);
    },
    [uid, persistLocal, photos, changePhoto]
  );

  /* ---------- Anggaran dan kantong ---------- */

  const upsertBudget = useCallback(
    async (category: Category, limitAmount: number, month?: string) => {
      setSyncError(null);
      const targetMonth = month ?? getCurrentMonthKey();
      const existing = budgets.find((b) => b.category === category && b.month === targetMonth);
      const item: BudgetItem = {
        id: existing?.id ?? ownBudgetId(category, targetMonth) ?? makeId('bgt'),
        ownerId: uid ?? LOCAL_OWNER,
        category,
        limitAmount: Math.max(1, cleanAmount(limitAmount)),
        month: targetMonth,
      };
      if (uid) {
        const ref = doc(db, `users/${uid}/budgets`, item.id);
        await (existing
          ? updateDoc(ref, { ...budgetFields(item), updatedAt: serverTimestamp() })
          : setDoc(ref, {
              ownerId: uid,
              ...budgetFields(item),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
        ).catch((e) => handleFirestoreError(e, OperationType.WRITE, ref.path));
      }
      setBudgets((prev) => {
        const next = existing ? prev.map((b) => (b.id === item.id ? item : b)) : [...prev, item];
        persistLocal(undefined, next);
        return next;
      });
    },
    [uid, budgets, persistLocal]
  );

  // Batas terbawa dari bulan ke bulan, jadi semua bulannya dihapus supaya batas lama tidak muncul lagi
  const deleteBudget = useCallback(
    async (category: Category) => {
      setSyncError(null);
      if (uid) {
        const path = `users/${uid}/budgets`;
        const batch = writeBatch(db);
        for (const b of budgets) if (b.category === category) batch.delete(doc(db, path, b.id));
        await batch.commit().catch((e) => handleFirestoreError(e, OperationType.DELETE, path));
      }
      setBudgets((prev) => {
        const next = prev.filter((b) => b.category !== category);
        persistLocal(undefined, next);
        return next;
      });
    },
    [uid, budgets, persistLocal]
  );

  const addGoal = useCallback<StoreContextValue['addGoal']>(
    async (input) => {
      setSyncError(null);
      const item: GoalItem = {
        id: makeId('goal'),
        ownerId: uid ?? LOCAL_OWNER,
        name: cleanText(input.name, BLUEPRINT_LIMITS.goalNameMax) || 'Tabungan Baru',
        targetAmount: Math.max(1, cleanAmount(input.targetAmount)),
        currentAmount: cleanAmount(input.currentAmount),
        deadline: cleanDate(input.deadline) ?? '',
        color: input.color,
      };
      if (uid) {
        const ref = doc(db, `users/${uid}/goals`, item.id);
        await setDoc(ref, {
          ownerId: uid,
          ...goalFields(item),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((e) => handleFirestoreError(e, OperationType.CREATE, ref.path));
      }
      setGoals((prev) => {
        const next = [...prev, item];
        persistLocal(undefined, undefined, next);
        return next;
      });
    },
    [uid, persistLocal]
  );

  const updateGoalAmount = useCallback(
    async (id: string, currentAmount: number) => {
      setSyncError(null);
      const amount = cleanAmount(currentAmount);
      if (uid) {
        const ref = doc(db, `users/${uid}/goals`, id);
        await updateDoc(ref, { currentAmount: amount, updatedAt: serverTimestamp() }).catch((e) =>
          handleFirestoreError(e, OperationType.UPDATE, ref.path)
        );
      }
      setGoals((prev) => {
        const next = prev.map((g) => (g.id === id ? { ...g, currentAmount: amount } : g));
        persistLocal(undefined, undefined, next);
        return next;
      });
    },
    [uid, persistLocal]
  );

  const deleteGoal = useCallback(
    async (id: string) => {
      setSyncError(null);
      if (uid) {
        const ref = doc(db, `users/${uid}/goals`, id);
        await deleteDoc(ref).catch((e) => handleFirestoreError(e, OperationType.DELETE, ref.path));
      }
      setGoals((prev) => {
        const next = prev.filter((g) => g.id !== id);
        persistLocal(undefined, undefined, next);
        return next;
      });
    },
    [uid, persistLocal]
  );

  /* ---------- Akun, transfer, aset, kategori ---------- */

  const saveWealth = useCallback(
    (next: WealthData) => {
      const savedAt = Date.now();
      applyWealth(next);
      if (!writeLocal(wealthKey(uid), { ...next, savedAt }) && !uid) setSyncError(STORAGE_FULL);
      if (uid && wealthOnline.current) {
        void pushWealth(uid, next, savedAt).catch(() => {
          setSyncError('Perubahan akun tersimpan di perangkat ini, tetapi belum sampai ke akun Google Anda.');
        });
      }
    },
    [uid, pushWealth, applyWealth]
  );

  const saveAccount = useCallback(
    (input: AccountInput, id?: string) => {
      const accountId = id ?? `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      saveWealth(withAccount(wealthRef.current, transactions, getTodayDateStr(), accountId, input));
    },
    [transactions, saveWealth]
  );

  const deleteAccount = useCallback((id: string) => saveWealth(removeAccount(wealthRef.current, id)), [saveWealth]);

  const saveTransfer = useCallback(
    (input: TransferInput, id?: string) => {
      const item: TransferItem = {
        id: id ?? makeId('tf'),
        from: input.from,
        to: input.to,
        amount: Math.max(1, cleanAmount(input.amount)),
        date: cleanDate(input.date) ?? getTodayDateStr(),
        time: cleanTime(input.time),
        notes: cleanText(input.notes, BLUEPRINT_LIMITS.notesMax),
      };
      const now = wealthRef.current;
      saveWealth({ ...now, transfers: sortTransfers([item, ...now.transfers.filter((t) => t.id !== item.id)]) });
    },
    [saveWealth]
  );

  const deleteTransfer = useCallback(
    (id: string) =>
      saveWealth({ ...wealthRef.current, transfers: wealthRef.current.transfers.filter((t) => t.id !== id) }),
    [saveWealth]
  );

  const saveCategory = useCallback(
    (id: Category, input: CategoryInput) =>
      saveWealth({ ...wealthRef.current, categories: withCategory(wealthRef.current.categories, id, input) }),
    [saveWealth]
  );

  const deleteCategory = useCallback(
    async (id: Category, into: Category) => {
      if (budgets.some((b) => b.category === id)) await deleteBudget(id);
      const now = wealthRef.current;
      saveWealth({ ...now, categories: removeCategory(now.categories, id, into) });
    },
    [budgets, deleteBudget, saveWealth]
  );

  const restoreCategory = useCallback(
    (id: Category) =>
      saveWealth({ ...wealthRef.current, categories: withRestored(wealthRef.current.categories, id) }),
    [saveWealth]
  );

  /* ---------- Profil dan seluruh data ---------- */

  const saveUsername = useCallback(
    async (value: string) => {
      const username = cleanText(value, BLUEPRINT_LIMITS.usernameMax);
      if (uid) {
        const ref = doc(db, `users/${uid}/profile`, 'info');
        await updateDoc(ref, { displayName: username || 'Pengguna', updatedAt: serverTimestamp() }).catch((e) =>
          handleFirestoreError(e, OperationType.UPDATE, ref.path)
        );
      } else {
        writeLocal(LOCAL_PROFILE_KEY, { ...profile, username });
      }
      setProfile((prev) => ({ ...prev, username }));
    },
    [uid, profile]
  );

  /** Mengganti seluruh catatan sekaligus, di cloud hanya bagian yang berbeda. */
  const replaceAll = useCallback(
    async (next: UserData) => {
      setSyncError(null);
      if (uid) {
        const path = `users/${uid}`;
        const parts = [
          diffCollection(`${path}/transactions`, uid, transactions, next.transactions, txFields),
          diffCollection(`${path}/budgets`, uid, budgets, next.budgets, budgetFields),
          diffCollection(`${path}/goals`, uid, goals, next.goals, goalFields),
        ];
        const ops = [...parts.flatMap((p) => p.writes), ...parts.flatMap((p) => p.deletes)];
        for (let i = 0; i < ops.length; i += BATCH_SIZE) {
          const batch = writeBatch(db);
          for (const op of ops.slice(i, i + BATCH_SIZE)) op(batch);
          await batch.commit().catch((e) => handleFirestoreError(e, OperationType.WRITE, path));
        }
      }
      const kept = new Set(next.transactions.map((t) => t.id));
      for (const t of transactions) if (!kept.has(t.id) && photos[t.id]) await changePhoto(t.id, null);
      const sorted = sortTx(next.transactions);
      setTransactions(sorted);
      setBudgets(next.budgets);
      setGoals(next.goals);
      persistLocal(sorted, next.budgets, next.goals);
      saveWealth(next.wealth);
    },
    [uid, transactions, budgets, goals, photos, changePhoto, persistLocal, saveWealth]
  );

  const resetData = useCallback(
    async (to: 'empty' | 'demo') => {
      forgetAdvice(uid);
      if (to === 'empty') return replaceAll(emptyData());
      if (!uid) {
        return replaceAll({
          transactions: createSeedTransactions(LOCAL_OWNER),
          budgets: createSeedBudgets(LOCAL_OWNER),
          goals: createSeedGoals(LOCAL_OWNER),
          wealth: createSeedWealth(),
        });
      }
      // Di cloud contohnya sedikit saja supaya hemat kuota
      return replaceAll({
        ...emptyData(),
        transactions: createCompactCloudSeedTransactions(uid),
        budgets: createSeedBudgets(uid).slice(0, 5),
      });
    },
    [uid, replaceAll]
  );

  const exportBackup = useCallback(async () => {
    const data: UserData = { transactions, budgets, goals, wealth };
    const saved: Record<string, string> = {};
    for (const { id } of transactions) {
      const url = photos[id] ? await photoToUrl(id) : null;
      if (url) saved[id] = url;
    }
    return writeBackup(data, { exportedAt: new Date().toISOString(), username: profile.username, photos: saved });
  }, [transactions, budgets, goals, wealth, photos, profile.username]);

  const readBackupFile = useCallback((text: string) => readBackup(text, uid ?? LOCAL_OWNER), [uid]);

  const importBackup = useCallback(
    async (backup: Backup, how: 'merge' | 'replace') => {
      const known = new Set(how === 'merge' ? transactions.map((t) => t.id) : []);
      await replaceAll(how === 'merge' ? mergeData({ transactions, budgets, goals, wealth }, backup) : backup);
      for (const { id } of backup.transactions) {
        if (backup.photos[id] && !known.has(id)) await changePhoto(id, urlToPhoto(backup.photos[id]));
      }
    },
    [transactions, budgets, goals, wealth, replaceAll, changePhoto]
  );

  const copyDeviceData = useCallback(async () => {
    if (!uid) return;
    const own = withoutDemo(loadDevice());
    const mine = <T extends { ownerId: string }>(items: T[]) => items.map((item) => ({ ...item, ownerId: uid }));
    await replaceAll(
      mergeData(
        { transactions, budgets, goals, wealth },
        { ...own, transactions: mine(own.transactions), budgets: mine(own.budgets), goals: mine(own.goals) }
      )
    );
  }, [uid, transactions, budgets, goals, wealth, replaceAll]);

  const clearSyncError = useCallback(() => setSyncError(null), []);
  const demo = useMemo(() => hasDemo(transactions), [transactions]);
  const categories = useMemo(() => categoryBook(wealth.categories), [wealth.categories]);
  const shownTransactions = useMemo(() => withCurrentCategory(transactions, categories), [transactions, categories]);
  const shownBudgets = useMemo(() => activeBudgets(budgets, categories), [budgets, categories]);
  const deviceCount = useMemo(() => {
    const known = new Set(transactions.map((t) => t.id));
    return deviceIds.filter((id) => !known.has(id)).length;
  }, [deviceIds, transactions]);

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
      profile,
      saveUsername,
      wealthSynced,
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
      updateGoalAmount,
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
      profile,
      saveUsername,
      wealthSynced,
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
      updateGoalAmount,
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
