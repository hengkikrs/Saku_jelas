import { MAIN_ACCOUNT, closePocket, emptyWealth, pocketIdOf, readWealth, removeAccount, sortTransfers } from './accounts';
import { emptyData, type UserData } from './backup';
import { FALLBACK, categoryBook, removeCategory, restoreCategory } from './categories';
import { cleanAmount } from './clean';
import type {
  AccountItem,
  BudgetItem,
  Category,
  CategoryItem,
  GoalItem,
  TransactionItem,
  TransferItem,
  WealthData,
  WealthItem,
} from './types';

/* ---------- Perubahan ----------
 * Yang disimpan dan dikirim ke cloud adalah apa yang dilakukan pengguna, bukan isi akhirnya. Perubahan itu
 * diterapkan lagi di atas isi terbaru, jadi tambahan dari perangkat lain tidak tertimpa.
 */

export type Change =
  | { do: 'putTransaction'; item: TransactionItem }
  | { do: 'dropTransaction'; id: string }
  /** Satu kategori satu batas per bulan; bila sudah ada, nominalnya yang berganti */
  | { do: 'putBudget'; item: BudgetItem }
  | { do: 'dropBudget'; id: string }
  | { do: 'dropBudgetsOf'; category: Category }
  | { do: 'putGoal'; item: GoalItem }
  /** `into`: akun yang menerima kembali isinya, kalau tidak ada akun utama */
  | { do: 'dropGoal'; id: string; into?: string }
  /** Mengubah isi yang tidak berasal dari akun, sebagai selisih supaya dua perangkat tidak saling menimpa */
  | { do: 'fillGoal'; id: string; amount: number }
  | { do: 'account'; id: string; set: Partial<AccountItem>; fresh?: true }
  | { do: 'dropAccount'; id: string }
  | { do: 'putTransfer'; item: TransferItem }
  | { do: 'dropTransfer'; id: string }
  /** Nilai null menghapus catatan nilai pada tanggal itu */
  | { do: 'asset'; id: string; set: Partial<Pick<WealthItem, 'name' | 'kind'>>; values: [string, number | null][]; fresh?: true }
  | { do: 'dropAsset'; id: string }
  | { do: 'category'; item: CategoryItem }
  | { do: 'dropCategory'; id: Category; into: Category }
  | { do: 'restoreCategory'; id: Category }
  /** Mengganti seluruh isi: reset dan pemulihan cadangan */
  | { do: 'wealth'; wealth: WealthData }
  /** Isi perangkat dari versi lama aplikasi yang belum sempat terkirim */
  | { do: 'overlayWealth'; wealth: WealthData }
  | { do: 'rename'; username: string };

export const KINDS = ['transactions', 'budgets', 'goals'] as const;
export type Kind = (typeof KINDS)[number];
export type Docs = Pick<UserData, Kind>;
type Doc = TransactionItem | BudgetItem | GoalItem;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const replace = <T extends { id: string }>(items: T[], item: T): T[] =>
  items.some((x) => x.id === item.id) ? items.map((x) => (x.id === item.id ? item : x)) : [...items, item];
const without = <T extends { id: string }>(items: T[], id: string): T[] => items.filter((x) => x.id !== id);
const withCategories = (wealth: WealthData, categories: CategoryItem[]): WealthData => ({ ...wealth, categories });

function putCategory(items: CategoryItem[] = [], item: CategoryItem): CategoryItem[] {
  const book = categoryBook(items);
  const twin = book.expense.find((id) => id !== item.id && book.name(id).toLowerCase() === item.name.toLowerCase());
  const old = items.find((c) => c.id === item.id);
  if (old) {
    // Nama yang keburu dipakai kategori lain tidak diambil; yang sudah dihapus tetap terhapus
    return items.map((c) =>
      c === old ? { ...c, name: twin ? c.name : item.name, icon: item.icon, ...(item.into ? { into: item.into } : {}) } : c
    );
  }
  // Dua perangkat membuat kategori bernama sama: catatannya disatukan di yang lebih dulu ada
  return [...items, twin && !item.into ? { ...item, into: twin } : item];
}

function applyToWealth(wealth: WealthData, c: Change, hasGoal: (id: string) => boolean): WealthData {
  switch (c.do) {
    case 'account': {
      const old = wealth.accounts.find((a) => a.id === c.id);
      if (old) return { ...wealth, accounts: replace(wealth.accounts, { ...old, ...c.set }) };
      if (!c.fresh) return wealth;
      const item: AccountItem = { name: 'Akun', kind: 'other', holder: '', number: '', opening: 0, ...c.set, id: c.id };
      return { ...wealth, accounts: [...wealth.accounts, item] };
    }
    case 'dropAccount':
      return removeAccount(wealth, c.id);
    case 'putTransfer': {
      // Kantongnya sudah dihapus perangkat lain: uangnya tetap di akun
      const pockets = [c.item.from, c.item.to].map(pocketIdOf);
      if (pockets.some((id) => id && !hasGoal(id))) return wealth;
      // Akun yang sudah dihapus perangkat lain isinya pindah ke akun utama
      const known = (id: string) => (pocketIdOf(id) || wealth.accounts.some((a) => a.id === id) ? id : MAIN_ACCOUNT);
      const item = { ...c.item, from: known(c.item.from), to: known(c.item.to) };
      const rest = without(wealth.transfers, item.id);
      return { ...wealth, transfers: item.from === item.to ? rest : sortTransfers([item, ...rest]) };
    }
    case 'dropTransfer':
      return { ...wealth, transfers: without(wealth.transfers, c.id) };
    case 'asset': {
      const old = wealth.items.find((i) => i.id === c.id);
      if (!old && !c.fresh) return wealth;
      const values = new Map((old?.values ?? []).map((v) => [v.date, v.value]));
      for (const [date, value] of c.values) {
        if (value === null) values.delete(date);
        else values.set(date, value);
      }
      const item: WealthItem = {
        id: c.id,
        name: c.set.name ?? old?.name ?? 'Aset',
        kind: c.set.kind ?? old?.kind ?? 'asset',
        values: [...values].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date)),
      };
      return { ...wealth, items: item.values.length ? replace(wealth.items, item) : without(wealth.items, c.id) };
    }
    case 'dropAsset':
      return { ...wealth, items: without(wealth.items, c.id) };
    case 'category':
      return withCategories(wealth, putCategory(wealth.categories, c.item));
    case 'dropCategory': {
      const into = categoryBook(wealth.categories).resolve(c.into);
      return withCategories(wealth, removeCategory(wealth.categories, c.id, into === c.id ? FALLBACK : into));
    }
    case 'restoreCategory':
      return withCategories(wealth, restoreCategory(wealth.categories, c.id));
    case 'wealth':
      return c.wealth;
    case 'overlayWealth': {
      const over = <T extends { id: string }>(items: T[], mine: T[]) => mine.reduce(replace, items);
      return {
        accounts: over(wealth.accounts, c.wealth.accounts),
        transfers: sortTransfers(over(wealth.transfers, c.wealth.transfers)),
        items: over(wealth.items, c.wealth.items),
        categories: over(wealth.categories ?? [], c.wealth.categories ?? []),
      };
    }
    default:
      return wealth;
  }
}

const budgetKey = (b: Pick<BudgetItem, 'category' | 'month'>) => `${b.category}|${b.month}`;

/** Isi setelah semua perubahan diterapkan berurutan. Bagian yang tidak tersentuh tetap objek yang sama. */
export function applyChanges(data: UserData, changes: Change[]): UserData {
  const touched: Partial<Record<Kind, Map<string, Doc>>> = {};
  const map = <T extends Doc>(kind: Kind) =>
    (touched[kind] ??= new Map((data[kind] as Doc[]).map((x) => [x.id, x]))) as Map<string, T>;
  let budgetIds: Map<string, string> | null = null;
  let wealth = data.wealth;
  const hasGoal = (id: string) => (touched.goals ? touched.goals.has(id) : data.goals.some((g) => g.id === id));

  for (const c of changes) {
    switch (c.do) {
      case 'putTransaction':
        map('transactions').set(c.item.id, c.item);
        break;
      case 'dropTransaction':
        map('transactions').delete(c.id);
        break;
      case 'putBudget': {
        const budgets = map<BudgetItem>('budgets');
        budgetIds ??= new Map([...budgets.values()].map((b) => [budgetKey(b), b.id]));
        const id = budgetIds.get(budgetKey(c.item)) ?? c.item.id;
        budgets.set(id, { ...c.item, id });
        budgetIds.set(budgetKey(c.item), id);
        break;
      }
      case 'dropBudget':
        map('budgets').delete(c.id);
        budgetIds = null;
        break;
      case 'dropBudgetsOf':
        for (const b of map<BudgetItem>('budgets').values()) if (b.category === c.category) map('budgets').delete(b.id);
        budgetIds = null;
        break;
      case 'putGoal':
        map('goals').set(c.item.id, c.item);
        break;
      case 'dropGoal':
        map('goals').delete(c.id);
        wealth = closePocket(wealth, c.id, c.into);
        break;
      case 'fillGoal': {
        const goal = map<GoalItem>('goals').get(c.id);
        if (goal) map('goals').set(c.id, { ...goal, currentAmount: cleanAmount(goal.currentAmount + c.amount) });
        break;
      }
      default:
        wealth = applyToWealth(wealth, c, hasGoal);
    }
  }
  const list = <K extends Kind>(kind: K) => (touched[kind] ? [...touched[kind].values()] : data[kind]) as UserData[K];
  return { transactions: list('transactions'), budgets: list('budgets'), goals: list('goals'), wealth };
}

/** Perubahan pada koleksi dokumen saja; sisanya disimpan di dokumen wealth. */
export const isDocChange = (c: Change) => /(Transaction|Budget|BudgetsOf|Goal)$/.test(c.do);

/** Perubahan yang membawa `prev` ke `next`, untuk bagian aplikasi yang menyimpan daftar sekaligus. */
export function diffWealth(prev: WealthData, next: WealthData): Change[] {
  const changes: Change[] = [];
  const pairs = <T extends { id: string }>(a: T[], b: T[]) => {
    const before = new Map(a.map((x) => [x.id, x]));
    const after = new Set(b.map((x) => x.id));
    return {
      changed: b.filter((x) => !same(before.get(x.id), x)).map((x) => [before.get(x.id), x] as const),
      gone: a.filter((x) => !after.has(x.id)),
    };
  };

  const accounts = pairs(prev.accounts, next.accounts);
  for (const [old, item] of accounts.changed) {
    const keys = (Object.keys(item) as (keyof AccountItem)[]).filter((k) => k !== 'id' && item[k] !== old?.[k]);
    changes.push({
      do: 'account',
      id: item.id,
      set: Object.fromEntries(keys.map((k) => [k, item[k]])),
      ...(old ? {} : { fresh: true as const }),
    });
  }
  for (const { id } of accounts.gone) changes.push({ do: 'dropAccount', id });

  const transfers = pairs(prev.transfers, next.transfers);
  for (const [, item] of transfers.changed) changes.push({ do: 'putTransfer', item });
  for (const { id } of transfers.gone) changes.push({ do: 'dropTransfer', id });

  const items = pairs(prev.items, next.items);
  for (const [old, item] of items.changed) {
    const before = new Map((old?.values ?? []).map((v) => [v.date, v.value]));
    const after = new Map(item.values.map((v) => [v.date, v.value]));
    changes.push({
      do: 'asset',
      id: item.id,
      set: { ...(old?.name === item.name ? {} : { name: item.name }), ...(old?.kind === item.kind ? {} : { kind: item.kind }) },
      values: [
        ...[...after].filter(([date, value]) => before.get(date) !== value),
        ...[...before.keys()].filter((date) => !after.has(date)).map((date): [string, null] => [date, null]),
      ],
      ...(old ? {} : { fresh: true as const }),
    });
  }
  for (const { id } of items.gone) changes.push({ do: 'dropAsset', id });

  for (const [, item] of pairs(prev.categories ?? [], next.categories ?? []).changed) changes.push({ do: 'category', item });
  return changes;
}

/** Perubahan yang mengganti semua catatan dengan `next`. */
export function diffData(prev: UserData, next: UserData, wealth: 'merge' | 'replace'): Change[] {
  const changes: Change[] = [];
  const add = <T extends { id: string }>(a: T[], b: T[], put: (item: T) => Change, drop: (id: string) => Change) => {
    const before = new Map(a.map((x) => [x.id, x]));
    const after = new Set(b.map((x) => x.id));
    for (const x of a) if (!after.has(x.id)) changes.push(drop(x.id));
    for (const x of b) if (!same(before.get(x.id), x)) changes.push(put(x));
  };
  add(prev.transactions, next.transactions, (item) => ({ do: 'putTransaction', item }), (id) => ({ do: 'dropTransaction', id }));
  add(prev.budgets, next.budgets, (item) => ({ do: 'putBudget', item }), (id) => ({ do: 'dropBudget', id }));
  add(prev.goals, next.goals, (item) => ({ do: 'putGoal', item }), (id) => ({ do: 'dropGoal', id }));
  if (wealth === 'merge') changes.push(...diffWealth(prev.wealth, next.wealth));
  else if (!same(prev.wealth, next.wealth)) changes.push({ do: 'wealth', wealth: next.wealth });
  return changes;
}

/* ---------- Dokumen yang ditulis ---------- */

export type DocWrite = { [K in Kind]: { in: K; id: string; item: UserData[K][number] | null; create: boolean } }[Kind];

/** Dokumen yang harus ditulis supaya cloud, yang isinya `prev`, menjadi `next`. */
export function docWrites(prev: Docs, next: Docs): DocWrite[] {
  const writes: DocWrite[] = [];
  for (const kind of KINDS) {
    if (prev[kind] === next[kind]) continue;
    const before = new Map((prev[kind] as Doc[]).map((x) => [x.id, x]));
    const kept = new Set<string>();
    for (const item of next[kind] as Doc[]) {
      kept.add(item.id);
      const old = before.get(item.id);
      if (!old || !same(old, item)) writes.push({ in: kind, id: item.id, item, create: !old } as DocWrite);
    }
    for (const id of before.keys()) if (!kept.has(id)) writes.push({ in: kind, id, item: null, create: false });
  }
  return writes;
}

/* ---------- Daftar perubahan terakhir ----------
 * Ditulis di dokumen yang sama dengan daftar akun, dalam transaksi yang sama dengan catatannya. Perangkat lain
 * cukup membaca satu dokumen ini untuk tahu catatan mana yang harus diambil ulang.
 */

export interface ChangeLog {
  /** Berganti bila daftarnya dibuat ulang; perangkat yang memegang kunci lama membaca semuanya lagi */
  key: string;
  n: number;
  /** Perubahan sampai nomor ini sudah tidak tercatat */
  from: number;
  /** `+transactions/id` ditulis, `-transactions/id` dihapus */
  docs: [string, number][];
  /** Perubahan terakhir yang sudah diterima dari tiap perangkat, supaya kiriman ulang tidak dihitung dua kali */
  by: [string, number][];
}
export interface Cursor {
  key: string;
  n: number;
}

const LOG_MAX = 400;
const DEVICES_MAX = 20;

export const newLog = (key: string): ChangeLog => ({ key, n: 1, from: 1, docs: [], by: [] });
export const cursorOf = ({ key, n }: ChangeLog): Cursor => ({ key, n });
export const atCursor = (log: ChangeLog | null, cursor: Cursor | null) =>
  !!log && !!cursor && log.key === cursor.key && log.n === cursor.n;
export const receivedFrom = (log: ChangeLog, device: string) => log.by.find(([d]) => d === device)?.[1] ?? 0;

export function extendLog(log: ChangeLog, device: string, last: number, writes: DocWrite[]): ChangeLog {
  const n = log.n + 1;
  const fresh = writes.map((w): [string, number] => [`${w.item ? '+' : '-'}${w.in}/${w.id}`, n]);
  const names = new Set(fresh.map(([name]) => name.slice(1)));
  const docs = [...log.docs.filter(([name]) => !names.has(name.slice(1))), ...fresh];
  const dropped = docs.splice(0, Math.max(0, docs.length - LOG_MAX));
  return {
    key: log.key,
    n,
    from: dropped.length ? dropped[dropped.length - 1][1] : log.from,
    docs,
    by: [...log.by.filter(([d]) => d !== device), [device, last] as [string, number]].slice(-DEVICES_MAX),
  };
}

export interface Touched {
  read: { in: Kind; id: string }[];
  gone: { in: Kind; id: string }[];
}

/** Dokumen yang berubah sejak `cursor`, atau null bila daftarnya tidak menjangkau sejauh itu. */
export function touchedSince(log: ChangeLog, cursor: Cursor): Touched | null {
  if (log.key !== cursor.key || cursor.n < log.from || cursor.n > log.n) return null;
  const touched: Touched = { read: [], gone: [] };
  for (const [name, n] of log.docs) {
    if (n <= cursor.n) continue;
    const slash = name.indexOf('/');
    (name[0] === '+' ? touched.read : touched.gone).push({ in: name.slice(1, slash) as Kind, id: name.slice(slash + 1) });
  }
  return touched;
}

/** Isi dokumen yang dibaca ulang menggantikan salinan di perangkat; yang tidak ditemukan berarti sudah dihapus. */
export function mergeDocs(docs: Docs, touched: Touched, found: Docs): Docs {
  const next = { ...docs };
  for (const kind of KINDS) {
    const ids = [...touched.read, ...touched.gone].filter((t) => t.in === kind).map((t) => t.id);
    if (!ids.length) continue;
    const map = new Map((docs[kind] as Doc[]).map((x) => [x.id, x]));
    for (const id of ids) map.delete(id);
    for (const item of found[kind] as Doc[]) map.set(item.id, item);
    (next as Record<Kind, Doc[]>)[kind] = [...map.values()];
  }
  return next;
}

/* ---------- Isi dokumen wealth ---------- */

export interface Head {
  wealth: WealthData;
  username: string | null;
  /** null: dokumen belum ada, atau terakhir ditulis versi lama aplikasi yang belum mengenal daftar perubahan */
  log: ChangeLog | null;
  savedAt: number;
}

const PAYLOAD_MAX = 490_000;

export function readHead(payload: unknown, savedAt: unknown): Head {
  let raw: Record<string, unknown> | null = null;
  try {
    raw = JSON.parse(String(payload));
  } catch {
    // Isi yang tidak terbaca diperlakukan seperti dokumen yang belum ada
  }
  const log = raw?.log as ChangeLog | undefined;
  const whole = typeof log?.key === 'string' && Number.isInteger(log.n) && Array.isArray(log.docs) && Array.isArray(log.by);
  return {
    wealth: readWealth(raw) ?? emptyWealth(),
    username: typeof raw?.username === 'string' ? raw.username : null,
    log: whole ? { ...log, from: Number(log.from) || 0 } : null,
    savedAt: raw ? Number(savedAt) || 0 : 0,
  };
}

export function writeHead({ wealth, username, log }: Head): string {
  const pack = (log: ChangeLog | null) =>
    JSON.stringify({ ...wealth, ...(username === null ? {} : { username }), ...(log ? { log } : {}) });
  const full = pack(log);
  // Daftar akunnya lebih penting daripada daftar perubahan; perangkat lain lalu membaca semuanya sekali
  return full.length <= PAYLOAD_MAX || !log ? full : pack({ ...log, from: log.n, docs: [] });
}

export const emptyHead = (): Head => ({ wealth: emptyWealth(), username: null, log: null, savedAt: 0 });
export const noDocs = (): Docs => {
  const { transactions, budgets, goals } = emptyData();
  return { transactions, budgets, goals };
};
