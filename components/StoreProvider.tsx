'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
} from 'react';
import {
  collection,
  query,
  where,
  limit,
  getDocs,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  writeBatch,
  getDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import { useFirebaseAuth } from './FirebaseProvider';
import {
  BLUEPRINT_LIMITS,
  type BudgetItem,
  type ExpenseCategory,
  type GoalColor,
  type GoalItem,
  type TransactionItem,
  type WealthData,
} from '@/lib/types';
import {
  createCompactCloudSeedTransactions,
  createSeedBudgets,
  createSeedGoals,
  createSeedTransactions,
  createSeedWealth,
} from '@/lib/seed-data';
import { getCurrentMonthKey } from '@/lib/finance-utils';
import { cleanRegion, decodeLocation, encodeLocation, isValidPoint } from '@/lib/geo';
import { listPhotoIds, putPhoto, removePhoto } from '@/lib/photos';

// Awalan lama "sakujelas" dipertahankan agar catatan lokal pengguna tidak hilang
const LOCAL_TX_KEY = 'sakujelas_local_transactions_v1';
const LOCAL_BUDGET_KEY = 'sakujelas_local_budgets_v1';
const LOCAL_GOAL_KEY = 'sakujelas_local_goals_v1';
// Aset dan utang belum punya tempat di aturan Firestore, jadi selalu disimpan di perangkat
const wealthKey = (uid: string | null) => `cuanchill_wealth_v1_${uid ?? 'local'}`;
const EMPTY_WEALTH: WealthData = { openingBalance: 0, items: [] };

/** undefined: foto tidak diubah, null: dihapus, Blob: foto baru */
export type PhotoChange = Blob | null | undefined;

interface StoreContextValue {
  mode: 'local' | 'cloud';
  loading: boolean;
  syncError: string | null;
  transactions: TransactionItem[];
  budgets: BudgetItem[];
  goals: GoalItem[];
  wealth: WealthData;
  saveWealth: (next: WealthData) => void;
  /** Id transaksi yang punya foto di perangkat ini; angkanya berubah saat fotonya diganti */
  photos: Record<string, number>;
  addTransaction: (input: Omit<TransactionItem, 'id' | 'ownerId'>, photo?: PhotoChange) => Promise<void>;
  updateTransaction: (
    id: string,
    input: Partial<Omit<TransactionItem, 'id' | 'ownerId'>>,
    photo?: PhotoChange
  ) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  upsertBudget: (category: ExpenseCategory, limitAmount: number, month?: string) => Promise<void>;
  deleteBudget: (id: string) => Promise<void>;
  addGoal: (input: {
    name: string;
    targetAmount: number;
    currentAmount: number;
    deadline: string;
    color: GoalColor;
  }) => Promise<void>;
  updateGoalAmount: (id: string, currentAmount: number) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
  importDemoToCloud: () => Promise<void>;
  resetLocalDemo: () => void;
  clearSyncError: () => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
}

function clampString(val: string, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function clampAmount(val: number, allowZero = false): number {
  const n = Math.round(Number(val) || 0);
  if (allowZero) return Math.max(0, Math.min(BLUEPRINT_LIMITS.amountMax, n));
  return Math.max(1, Math.min(BLUEPRINT_LIMITS.amountMax, n));
}

/** Titik GPS hanya ikut bila lengkap dan masuk akal; wilayah kosong tidak disimpan. */
function pickPlace(input: Partial<TransactionItem>): Pick<TransactionItem, 'lat' | 'lng' | 'region'> {
  const region = cleanRegion(input.region ?? '');
  return {
    ...(region ? { region } : {}),
    ...(isValidPoint(input.lat, input.lng) ? { lat: input.lat, lng: input.lng } : {}),
  };
}

function loadWealth(uid: string | null): WealthData {
  try {
    const raw = window.localStorage.getItem(wealthKey(uid));
    const parsed = raw ? (JSON.parse(raw) as WealthData) : null;
    if (parsed && Number.isFinite(parsed.openingBalance) && Array.isArray(parsed.items)) return parsed;
  } catch {
    // data rusak: mulai dari awal
  }
  return uid ? EMPTY_WEALTH : createSeedWealth();
}

function sortTx(items: TransactionItem[]): TransactionItem[] {
  return [...items].sort((a, b) => {
    const dtA = `${a.date} ${a.time}`;
    const dtB = `${b.date} ${b.time}`;
    return dtB.localeCompare(dtA);
  });
}

function loadLocal<T>(key: string, fallback: () => T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      const initial = fallback();
      window.localStorage.setItem(key, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as T;
    if (Array.isArray(parsed)) return parsed;
    return fallback();
  } catch {
    return fallback();
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady } = useFirebaseAuth();
  const uid = user?.uid ?? null;

  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [budgets, setBudgets] = useState<BudgetItem[]>([]);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [wealth, setWealth] = useState<WealthData>(EMPTY_WEALTH);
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

  // Persist local mode mutations
  const persistLocal = useCallback(
    (
      nextTx?: TransactionItem[],
      nextBudgets?: BudgetItem[],
      nextGoals?: GoalItem[]
    ) => {
      if (uid) return;
      try {
        if (nextTx) window.localStorage.setItem(LOCAL_TX_KEY, JSON.stringify(nextTx));
        if (nextBudgets)
          window.localStorage.setItem(LOCAL_BUDGET_KEY, JSON.stringify(nextBudgets));
        if (nextGoals) window.localStorage.setItem(LOCAL_GOAL_KEY, JSON.stringify(nextGoals));
      } catch {
        // ignore storage quota errors
      }
    },
    [uid]
  );

  // Hydrate either Local Demo or Cloud Firestore once authReady
  useEffect(() => {
    if (!authReady) return;
    let active = true;

    const loadLocalAsync = async () => {
      await Promise.resolve();
      if (!active) return;
      setSyncError(null);
      setTransactions(sortTx(loadLocal(LOCAL_TX_KEY, () => createSeedTransactions('demo-local'))));
      setBudgets(loadLocal(LOCAL_BUDGET_KEY, () => createSeedBudgets('demo-local')));
      setGoals(loadLocal(LOCAL_GOAL_KEY, () => createSeedGoals('demo-local')));
      setWealth(loadWealth(null));
      setLoading(false);
    };

    if (!uid) {
      void loadLocalAsync();
      return () => {
        active = false;
      };
    }

    const loadCloud = async () => {
      await Promise.resolve();
      if (!active) return;
      setSyncError(null);
      setLoading(true);
      setWealth(loadWealth(uid));
      try {
        // Ensure private user profile doc exists
        const profilePath = `users/${uid}/profile`;
        const profileRef = doc(db, profilePath, 'info');
        const profileSnap = await getDoc(profileRef).catch((e) =>
          handleFirestoreError(e, OperationType.GET, `${profilePath}/info`)
        );

        if (!profileSnap.exists() && user?.emailVerified) {
          await setDoc(profileRef, {
            ownerId: uid,
            displayName: clampString(user.displayName || user.email?.split('@')[0] || 'Pengguna', 80),
            currency: 'IDR',
            monthlyIncomeTarget: 0,
            seededDemo: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((e) =>
            handleFirestoreError(e, OperationType.CREATE, `${profilePath}/info`)
          );
        }

        const txPath = `users/${uid}/transactions`;
        const txQuery = query(
          collection(db, txPath),
          where('ownerId', '==', uid),
          limit(200)
        );
        const budgetPath = `users/${uid}/budgets`;
        const budgetQuery = query(
          collection(db, budgetPath),
          where('ownerId', '==', uid),
          limit(50)
        );
        const goalPath = `users/${uid}/goals`;
        const goalQuery = query(
          collection(db, goalPath),
          where('ownerId', '==', uid),
          limit(30)
        );

        const [txSnap, bSnap, gSnap] = await Promise.all([
          getDocs(txQuery).catch((e) =>
            handleFirestoreError(e, OperationType.LIST, txPath)
          ),
          getDocs(budgetQuery).catch((e) =>
            handleFirestoreError(e, OperationType.LIST, budgetPath)
          ),
          getDocs(goalQuery).catch((e) =>
            handleFirestoreError(e, OperationType.LIST, goalPath)
          ),
        ]);

        if (!active) return;

        const nextTx: TransactionItem[] = txSnap.docs.map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            ownerId: String(raw.ownerId ?? uid),
            title: String(raw.title ?? ''),
            merchant: String(raw.merchant ?? ''),
            type: raw.type === 'income' ? 'income' : 'expense',
            amount: Number(raw.amount ?? 0),
            category: raw.category,
            paymentMethod: raw.paymentMethod,
            ...decodeLocation(String(raw.location ?? '')),
            district: raw.district,
            date: String(raw.date ?? ''),
            time: String(raw.time ?? '12:00'),
            notes: String(raw.notes ?? ''),
            receiptSource: raw.receiptSource ?? 'manual',
            itemsSummary: String(raw.itemsSummary ?? ''),
          };
        });

        const nextBudgets: BudgetItem[] = bSnap.docs.map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            ownerId: String(raw.ownerId ?? uid),
            category: raw.category,
            limitAmount: Number(raw.limitAmount ?? 0),
            month: String(raw.month ?? getCurrentMonthKey()),
          };
        });

        const nextGoals: GoalItem[] = gSnap.docs.map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            ownerId: String(raw.ownerId ?? uid),
            name: String(raw.name ?? ''),
            targetAmount: Number(raw.targetAmount ?? 0),
            currentAmount: Number(raw.currentAmount ?? 0),
            deadline: String(raw.deadline ?? ''),
            color: raw.color ?? 'teal',
          };
        });

        setTransactions(sortTx(nextTx));
        setBudgets(nextBudgets);
        setGoals(nextGoals);
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('quota')) {
          setSyncError(
            'Kuota harian Firestore tercapai. Kuota akan direset otomatis besok (tengah malam Pacific).'
          );
        } else {
          setSyncError('Gagal memuat data cloud. Periksa koneksi internet Anda.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadCloud();
    return () => {
      active = false;
    };
  }, [authReady, uid, user]);

  const addTransaction = useCallback(
    async (input: Omit<TransactionItem, 'id' | 'ownerId'>, photo?: PhotoChange) => {
      setSyncError(null);
      const id = makeId('tx');
      const ownerId = uid ?? 'demo-local';
      const payload: TransactionItem = {
        id,
        ownerId,
        title: clampString(input.title, BLUEPRINT_LIMITS.titleMax) || 'Transaksi',
        merchant: clampString(input.merchant, BLUEPRINT_LIMITS.merchantMax) || 'Merchant',
        type: input.type === 'income' ? 'income' : 'expense',
        amount: clampAmount(input.amount, false),
        category: input.category,
        paymentMethod: input.paymentMethod,
        location: clampString(input.location, BLUEPRINT_LIMITS.locationMax),
        district: input.district,
        date: /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : '2026-12-27',
        time: /^\d{2}:\d{2}$/.test(input.time) ? input.time : '12:00',
        notes: clampString(input.notes, BLUEPRINT_LIMITS.notesMax),
        receiptSource: input.receiptSource ?? 'manual',
        itemsSummary: clampString(input.itemsSummary, BLUEPRINT_LIMITS.itemsSummaryMax),
        ...pickPlace(input),
      };

      if (uid) {
        const txPath = `users/${uid}/transactions`;
        await setDoc(doc(db, txPath, id), {
          ownerId: payload.ownerId,
          title: payload.title,
          merchant: payload.merchant,
          type: payload.type,
          amount: payload.amount,
          category: payload.category,
          paymentMethod: payload.paymentMethod,
          location: encodeLocation(payload.location, payload.lat, payload.lng, payload.region),
          district: payload.district,
          date: payload.date,
          time: payload.time,
          notes: payload.notes,
          receiptSource: payload.receiptSource,
          itemsSummary: payload.itemsSummary,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((e) =>
          handleFirestoreError(e, OperationType.CREATE, `${txPath}/${id}`)
        );
      }

      setTransactions((prev) => {
        const next = sortTx([payload, ...prev]);
        persistLocal(next);
        return next;
      });
      if (photo) await changePhoto(id, photo);
    },
    [uid, persistLocal, changePhoto]
  );

  const updateTransaction = useCallback(
    async (
      id: string,
      input: Partial<Omit<TransactionItem, 'id' | 'ownerId'>>,
      photo?: PhotoChange
    ) => {
      setSyncError(null);
      const existing = transactions.find((t) => t.id === id);
      if (!existing) return;

      const updated: TransactionItem = {
        ...existing,
        title:
          input.title !== undefined
            ? clampString(input.title, BLUEPRINT_LIMITS.titleMax) || existing.title
            : existing.title,
        merchant:
          input.merchant !== undefined
            ? clampString(input.merchant, BLUEPRINT_LIMITS.merchantMax) || existing.merchant
            : existing.merchant,
        type: input.type ?? existing.type,
        amount: input.amount !== undefined ? clampAmount(input.amount, false) : existing.amount,
        category: input.category ?? existing.category,
        paymentMethod: input.paymentMethod ?? existing.paymentMethod,
        location:
          input.location !== undefined
            ? clampString(input.location, BLUEPRINT_LIMITS.locationMax)
            : existing.location,
        district: input.district ?? existing.district,
        date:
          input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
            ? input.date
            : existing.date,
        time:
          input.time && /^\d{2}:\d{2}$/.test(input.time)
            ? input.time
            : existing.time,
        notes:
          input.notes !== undefined
            ? clampString(input.notes, BLUEPRINT_LIMITS.notesMax)
            : existing.notes,
        receiptSource: input.receiptSource ?? existing.receiptSource,
        itemsSummary:
          input.itemsSummary !== undefined
            ? clampString(input.itemsSummary, BLUEPRINT_LIMITS.itemsSummaryMax)
            : existing.itemsSummary,
      };
      // Form selalu mengirim lat, lng, dan region; undefined berarti dihapus pengguna
      if ('lat' in input) {
        delete updated.lat;
        delete updated.lng;
        delete updated.region;
        Object.assign(updated, pickPlace(input));
      }

      if (uid) {
        const txPath = `users/${uid}/transactions/${id}`;
        await updateDoc(doc(db, txPath), {
          title: updated.title,
          merchant: updated.merchant,
          type: updated.type,
          amount: updated.amount,
          category: updated.category,
          paymentMethod: updated.paymentMethod,
          location: encodeLocation(updated.location, updated.lat, updated.lng, updated.region),
          district: updated.district,
          date: updated.date,
          time: updated.time,
          notes: updated.notes,
          receiptSource: updated.receiptSource,
          itemsSummary: updated.itemsSummary,
          updatedAt: serverTimestamp(),
        }).catch((e) =>
          handleFirestoreError(e, OperationType.UPDATE, txPath)
        );
      }

      setTransactions((prev) => {
        const next = sortTx(prev.map((t) => (t.id === id ? updated : t)));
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
        const txPath = `users/${uid}/transactions/${id}`;
        await deleteDoc(doc(db, txPath)).catch((e) =>
          handleFirestoreError(e, OperationType.DELETE, txPath)
        );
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

  const upsertBudget = useCallback(
    async (category: ExpenseCategory, limitAmount: number, month?: string) => {
      setSyncError(null);
      const targetMonth = month ?? getCurrentMonthKey();
      const safeLimit = clampAmount(limitAmount, false);
      const existing = budgets.find(
        (b) => b.category === category && b.month === targetMonth
      );
      const id = existing?.id ?? makeId('bgt');
      const ownerId = uid ?? 'demo-local';
      const item: BudgetItem = { id, ownerId, category, limitAmount: safeLimit, month: targetMonth };

      if (uid) {
        const bPath = `users/${uid}/budgets`;
        if (existing) {
          await updateDoc(doc(db, bPath, id), {
            category,
            limitAmount: safeLimit,
            month: targetMonth,
            updatedAt: serverTimestamp(),
          }).catch((e) =>
            handleFirestoreError(e, OperationType.UPDATE, `${bPath}/${id}`)
          );
        } else {
          await setDoc(doc(db, bPath, id), {
            ownerId,
            category,
            limitAmount: safeLimit,
            month: targetMonth,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((e) =>
            handleFirestoreError(e, OperationType.CREATE, `${bPath}/${id}`)
          );
        }
      }

      setBudgets((prev) => {
        const next = existing
          ? prev.map((b) => (b.id === id ? item : b))
          : [...prev, item];
        persistLocal(undefined, next);
        return next;
      });
    },
    [uid, budgets, persistLocal]
  );

  const deleteBudget = useCallback(
    async (id: string) => {
      setSyncError(null);
      if (uid) {
        const bPath = `users/${uid}/budgets/${id}`;
        await deleteDoc(doc(db, bPath)).catch((e) =>
          handleFirestoreError(e, OperationType.DELETE, bPath)
        );
      }
      setBudgets((prev) => {
        const next = prev.filter((b) => b.id !== id);
        persistLocal(undefined, next);
        return next;
      });
    },
    [uid, persistLocal]
  );

  const addGoal = useCallback(
    async (input: {
      name: string;
      targetAmount: number;
      currentAmount: number;
      deadline: string;
      color: GoalColor;
    }) => {
      setSyncError(null);
      const id = makeId('goal');
      const ownerId = uid ?? 'demo-local';
      const item: GoalItem = {
        id,
        ownerId,
        name: clampString(input.name, BLUEPRINT_LIMITS.goalNameMax) || 'Tabungan Baru',
        targetAmount: clampAmount(input.targetAmount, false),
        currentAmount: clampAmount(input.currentAmount, true),
        deadline: /^\d{4}-\d{2}-\d{2}$/.test(input.deadline) ? input.deadline : '',
        color: input.color,
      };

      if (uid) {
        const gPath = `users/${uid}/goals`;
        await setDoc(doc(db, gPath, id), {
          ownerId,
          name: item.name,
          targetAmount: item.targetAmount,
          currentAmount: item.currentAmount,
          deadline: item.deadline,
          color: item.color,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((e) =>
          handleFirestoreError(e, OperationType.CREATE, `${gPath}/${id}`)
        );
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
      const safeCurrent = clampAmount(currentAmount, true);
      if (uid) {
        const gPath = `users/${uid}/goals/${id}`;
        await updateDoc(doc(db, gPath), {
          currentAmount: safeCurrent,
          updatedAt: serverTimestamp(),
        }).catch((e) =>
          handleFirestoreError(e, OperationType.UPDATE, gPath)
        );
      }
      setGoals((prev) => {
        const next = prev.map((g) => (g.id === id ? { ...g, currentAmount: safeCurrent } : g));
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
        const gPath = `users/${uid}/goals/${id}`;
        await deleteDoc(doc(db, gPath)).catch((e) =>
          handleFirestoreError(e, OperationType.DELETE, gPath)
        );
      }
      setGoals((prev) => {
        const next = prev.filter((g) => g.id !== id);
        persistLocal(undefined, undefined, next);
        return next;
      });
    },
    [uid, persistLocal]
  );

  const importDemoToCloud = useCallback(async () => {
    if (!uid) return;
    setSyncError(null);
    const seedTx = createCompactCloudSeedTransactions(uid);
    const seedB = createSeedBudgets(uid).slice(0, 5);
    const batch = writeBatch(db);

    for (const tx of seedTx) {
      batch.set(doc(db, `users/${uid}/transactions`, tx.id), {
        ownerId: uid,
        title: tx.title,
        merchant: tx.merchant,
        type: tx.type,
        amount: tx.amount,
        category: tx.category,
        paymentMethod: tx.paymentMethod,
        location: tx.location,
        district: tx.district,
        date: tx.date,
        time: tx.time,
        notes: tx.notes,
        receiptSource: 'import',
        itemsSummary: tx.itemsSummary,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const b of seedB) {
      batch.set(doc(db, `users/${uid}/budgets`, b.id), {
        ownerId: uid,
        category: b.category,
        limitAmount: b.limitAmount,
        month: b.month,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(
      doc(db, `users/${uid}/profile`, 'info'),
      {
        seededDemo: true,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    await batch.commit().catch((e) =>
      handleFirestoreError(e, OperationType.WRITE, `users/${uid}/seed`)
    );

    setTransactions((prev) => sortTx([...seedTx, ...prev.filter((p) => !seedTx.some((s) => s.id === p.id))]));
    setBudgets((prev) => [...seedB, ...prev.filter((p) => !seedB.some((s) => s.id === p.id))]);
  }, [uid]);

  const saveWealth = useCallback(
    (next: WealthData) => {
      setWealth(next);
      try {
        window.localStorage.setItem(wealthKey(uid), JSON.stringify(next));
      } catch {
        // penyimpanan penuh: perubahan tetap terlihat sampai halaman ditutup
      }
    },
    [uid]
  );

  const resetLocalDemo = useCallback(() => {
    if (uid) return;
    const tx = sortTx(createSeedTransactions('demo-local'));
    const b = createSeedBudgets('demo-local');
    const g = createSeedGoals('demo-local');
    for (const t of transactions) {
      if (photos[t.id]) void changePhoto(t.id, null);
    }
    setTransactions(tx);
    setBudgets(b);
    setGoals(g);
    persistLocal(tx, b, g);
    saveWealth(createSeedWealth());
  }, [uid, transactions, photos, changePhoto, persistLocal, saveWealth]);

  const clearSyncError = useCallback(() => setSyncError(null), []);

  const value = useMemo<StoreContextValue>(
    () => ({
      mode,
      loading,
      syncError,
      transactions,
      photos,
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
    }),
    [
      mode,
      loading,
      syncError,
      transactions,
      photos,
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
    ]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
