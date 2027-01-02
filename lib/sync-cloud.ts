import type { User } from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  doc,
  documentId,
  endAt,
  getCountFromServer,
  getDocFromServer,
  getDocsFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  startAt,
  where,
  writeBatch,
  type DocumentReference,
  type DocumentSnapshot,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { budgetCategory, cloudCategory } from './categories';
import { cleanTransaction } from './clean';
import { getCurrentMonthKey, getTodayDateStr } from './finance-utils';
import { app } from './firebase';
import { decodeLocation, decodeNotes, encodeLocation, encodeNotes } from './geo';
import { CloudError, type Cloud, type CloudProblem, type CloudProfile } from './sync';
import { KINDS, noDocs, readHead, writeHead, type DocWrite, type Docs, type Kind } from './sync-data';
import type { BudgetItem, GoalItem, TransactionItem } from './types';

const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

// Hanya untuk pengujian di komputer pengembang; bagian ini terbuang dari build biasa
if (process.env.NEXT_PUBLIC_FIREBASE_EMULATOR) connectFirestoreEmulator(db, '127.0.0.1', 8080);

/* ---------- Bentuk dokumen, sama dengan firestore.rules ---------- */

const txFields = (t: TransactionItem) => {
  const location = encodeLocation(t.location, t.lat, t.lng, t.region, t.accountId, cloudCategory(t.category).own);
  return {
    title: t.title,
    merchant: t.merchant,
    type: t.type,
    amount: t.amount,
    category: cloudCategory(t.category).category,
    paymentMethod: t.paymentMethod,
    location,
    district: t.district,
    date: t.date,
    time: t.time,
    notes: encodeNotes(t.notes, t.location, location),
    receiptSource: t.receiptSource,
    itemsSummary: t.itemsSummary,
  };
};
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

type Snap = QueryDocumentSnapshot;
const read: { [K in Kind]: (d: Snap, uid: string) => Docs[K][number] } = {
  transactions: (d, uid) => {
    const raw = d.data();
    const { category = raw.category, ...place } = decodeLocation(String(raw.location ?? ''));
    const text = decodeNotes(String(raw.notes ?? ''), place.location);
    // Kategori yang diganti lewat versi lama aplikasi lebih baru daripada titipannya
    return cleanTransaction(d.id, uid, { ...raw, ...place, ...text, category: raw.category === 'Lainnya' ? category : raw.category });
  },
  budgets: (d, uid) => ({
    id: d.id,
    ownerId: uid,
    category: budgetCategory(d.id, d.get('category')),
    limitAmount: Number(d.get('limitAmount') ?? 0),
    month: String(d.get('month') ?? getCurrentMonthKey()),
  }),
  goals: (d, uid) => ({
    id: d.id,
    ownerId: uid,
    name: String(d.get('name') ?? ''),
    targetAmount: Number(d.get('targetAmount') ?? 0),
    currentAmount: Number(d.get('currentAmount') ?? 0),
    deadline: String(d.get('deadline') ?? ''),
    color: d.get('color') ?? 'teal',
  }),
};

/* ---------- Kegagalan ---------- */

const PROBLEMS: Record<string, CloudProblem> = {
  'permission-denied': 'denied',
  // Dokumen yang diubah sudah tidak ada, atau isinya tidak bisa diterima server
  'not-found': 'denied',
  'already-exists': 'denied',
  'failed-precondition': 'denied',
  'invalid-argument': 'denied',
  'resource-exhausted': 'quota',
  unavailable: 'offline',
  'deadline-exceeded': 'offline',
};

function cloudError(err: unknown): CloudError {
  if (err instanceof CloudError) return err;
  const { code = '', message = '' } = (err ?? {}) as { code?: string; message?: string };
  return new CloudError(PROBLEMS[code] ?? 'busy', message);
}

const asCloudError = (err: unknown): never => {
  throw cloudError(err);
};

/* ---------- Cloud ---------- */

/** `fallback` adalah profil dari akun Google, dipakai sampai pengguna mengganti namanya. */
export function createCloud(user: User, fallback: CloudProfile): Cloud {
  const { uid } = user;
  const root = `users/${uid}`;
  const headRef = doc(db, `${root}/wealth`, 'data');
  const profileRef = doc(db, `${root}/profile`, 'info');
  const refOf = (kind: Kind, id: string) => doc(db, `${root}/${kind}`, id);
  // Aturannya mewajibkan penyaring pemilik di setiap pencarian
  const mine = (kind: Kind, ...rest: QueryConstraint[]) =>
    query(collection(db, `${root}/${kind}`), where('ownerId', '==', uid), ...rest);

  const headOf = (snap: DocumentSnapshot) => readHead(snap.exists() ? snap.get('payload') : 'null', snap.get('savedAt'));
  const headDoc = (payload: string, savedAt: number) => ({ ownerId: uid, payload, savedAt, updatedAt: serverTimestamp() });

  interface Writer {
    set(ref: DocumentReference, data: object): unknown;
    update(ref: DocumentReference, data: object): unknown;
    delete(ref: DocumentReference): unknown;
  }
  const put = (to: Writer, w: DocWrite) => {
    const ref = refOf(w.in, w.id);
    if (!w.item) return to.delete(ref);
    const fields = w.in === 'transactions' ? txFields(w.item) : w.in === 'budgets' ? budgetFields(w.item) : goalFields(w.item);
    if (!w.create) return to.update(ref, { ...fields, updatedAt: serverTimestamp() });
    return to.set(ref, { ownerId: uid, ...fields, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  };

  /** Semua dokumen satu koleksi; tanpa ini saldo salah begitu catatan melewati satu halaman. */
  const readKind = async (kind: Kind): Promise<Snap[]> => {
    const PAGE = 500;
    const all: Snap[] = [];
    for (;;) {
      const last = all[all.length - 1];
      const page = await getDocsFromServer(mine(kind, orderBy(documentId()), ...(last ? [startAfter(last)] : []), limit(PAGE)));
      all.push(...page.docs);
      if (page.docs.length < PAGE) return all;
    }
  };

  return {
    watch: (onHead, onError) =>
      onSnapshot(
        headRef,
        // Tanpa metadata, tersambungnya kembali tidak diberitahukan bila isinya tidak berubah
        { includeMetadataChanges: true },
        (snap) => {
          if (!snap.metadata.fromCache) onHead(headOf(snap));
        },
        (err) => onError(cloudError(err))
      ),

    transact: (plan) =>
      runTransaction(db, async (tx) => {
        const head = headOf(await tx.get(headRef));
        const next = plan(head);
        if (!next) return { head, written: false };
        const payload = writeHead(next.head);
        const savedAt = Math.max(Date.now(), head.savedAt + 1);
        const writer = tx as unknown as Writer;
        for (const w of next.writes) put(writer, w);
        // Versi lama aplikasi membaca namanya dari sini
        if (next.head.username !== head.username) {
          writer.update(profileRef, { displayName: next.head.username || 'Pengguna', updatedAt: serverTimestamp() });
        }
        writer.set(headRef, headDoc(payload, savedAt));
        return { head: readHead(payload, savedAt), written: true };
      }).catch(asCloudError),

    async write(writes) {
      const batch = writeBatch(db);
      for (const w of writes) put(batch as unknown as Writer, w);
      await batch.commit().catch(asCloudError);
    },

    async readAll() {
      const [transactions, budgets, goals] = await Promise.all(KINDS.map(readKind)).catch(asCloudError);
      return {
        transactions: transactions.map((d) => read.transactions(d, uid)),
        budgets: budgets.map((d) => read.budgets(d, uid)),
        goals: goals.map((d) => read.goals(d, uid)),
      };
    },

    async readSome(docs) {
      const found = noDocs();
      // Bentuk pencariannya sama dengan readAll, jadi tidak membutuhkan indeks tambahan di Firestore
      await Promise.all(
        docs.map(async ({ in: kind, id }) => {
          const { docs: hits } = await getDocsFromServer(mine(kind, orderBy(documentId()), startAt(id), endAt(id)));
          for (const d of hits) (found[kind] as unknown[]).push(read[kind](d, uid));
        })
      ).catch(asCloudError);
      return found;
    },

    async count() {
      const counts = await Promise.all(KINDS.map(async (kind) => (await getCountFromServer(mine(kind))).data().count)).catch(asCloudError);
      return Object.fromEntries(KINDS.map((kind, i) => [kind, counts[i]])) as Record<Kind, number>;
    },

    async profile() {
      const snap = await getDocFromServer(profileRef).catch(asCloudError);
      if (snap.exists()) {
        const since = snap.get('createdAt')?.toDate?.() as Date | undefined;
        return {
          username: String(snap.get('displayName') || fallback.username),
          joinedAt: since ? getTodayDateStr(since) : fallback.joinedAt,
        };
      }
      if (user.emailVerified) {
        await setDoc(profileRef, {
          ownerId: uid,
          displayName: fallback.username,
          currency: 'IDR',
          monthlyIncomeTarget: 0,
          seededDemo: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(asCloudError);
      }
      return fallback;
    },
  };
}
