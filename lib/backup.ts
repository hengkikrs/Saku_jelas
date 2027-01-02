import { MAIN_ACCOUNT, accountBalances, emptyWealth, pocketIdOf, readWealth, sortTransfers } from './accounts';
import { activeBudgets, categoryBook, mergeCategories, ownBudgetId } from './categories';
import { cleanAmount, cleanDate, cleanText, cleanTransaction, isOwnCategory } from './clean';
import { SEED_OPENINGS, createSeedBudgets, createSeedTransactions, createSeedWealth } from './seed-data';
import {
  BLUEPRINT_LIMITS,
  EXPENSE_CATEGORIES,
  type AccountItem,
  type BudgetItem,
  type Category,
  type GoalColor,
  type GoalItem,
  type TransactionItem,
  type WealthData,
  type WealthItem,
} from './types';

/** Seluruh catatan pengguna, di layar maupun di dalam berkas cadangan. */
export interface UserData {
  transactions: TransactionItem[];
  budgets: BudgetItem[];
  goals: GoalItem[];
  wealth: WealthData;
}

export interface Backup extends UserData {
  exportedAt: string;
  username: string;
  /** Foto per id transaksi, dalam bentuk data URL */
  photos: Record<string, string>;
}

const APP = 'cuanchill';
const VERSION = 1;
const GOAL_COLORS: readonly GoalColor[] = ['teal', 'sky', 'amber', 'rose', 'slate'];

export const emptyData = (): UserData => ({ transactions: [], budgets: [], goals: [], wealth: emptyWealth() });

export function writeBackup(data: UserData, extra: Pick<Backup, 'exportedAt' | 'username' | 'photos'>): string {
  // Id pemilik tidak ikut supaya berkasnya bisa dipulihkan ke akun mana pun
  const strip = <T extends { ownerId: string }>(items: T[]) => items.map((item) => ({ ...item, ownerId: undefined }));
  return JSON.stringify({
    app: APP,
    version: VERSION,
    ...extra,
    transactions: strip(data.transactions),
    budgets: strip(data.budgets),
    goals: strip(data.goals),
    wealth: data.wealth,
  });
}

/** Membaca berkas cadangan dan membuang isi yang tidak sah. Melempar Error berisi pesan untuk pengguna. */
export function readBackup(text: string, ownerId: string): Backup {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Berkas ini bukan cadangan CuanChill. Pilih berkas .json hasil ekspor.');
  }
  if (!raw || typeof raw !== 'object' || raw.app !== APP) {
    throw new Error('Berkas ini bukan cadangan CuanChill. Pilih berkas .json hasil ekspor.');
  }
  if (Number(raw.version) > VERSION) {
    throw new Error('Cadangan ini dibuat versi CuanChill yang lebih baru. Muat ulang halaman, lalu coba lagi.');
  }

  /** Hanya objek dengan id yang sah dan belum terpakai */
  const rows = (value: unknown) => {
    const seen = new Set<string>();
    return (Array.isArray(value) ? value : []).filter((row): row is Record<string, unknown> & { id: string } => {
      if (!row || typeof row.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(row.id) || seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    });
  };

  const photos: Record<string, string> = {};
  for (const [id, url] of Object.entries((raw.photos as object) ?? {})) {
    if (typeof url === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(url)) photos[id] = url;
  }
  const goals = rows(raw.goals)
    .filter((g) => cleanAmount(g.targetAmount) > 0)
    .map((g) => ({
      id: g.id,
      ownerId,
      name: cleanText(g.name, BLUEPRINT_LIMITS.goalNameMax) || 'Tabungan',
      targetAmount: cleanAmount(g.targetAmount),
      currentAmount: cleanAmount(g.currentAmount),
      deadline: cleanDate(g.deadline) ?? '',
      color: GOAL_COLORS.find((c) => c === g.color) ?? 'teal',
    }));
  const wealth = readWealth(raw.wealth) ?? emptyWealth();
  // Setoran ke kantong yang tidak ada akan memotong saldo tanpa tujuan
  const known = (place: string) => pocketIdOf(place) === null || goals.some((g) => g.id === pocketIdOf(place));
  return {
    exportedAt: cleanText(raw.exportedAt, 40),
    username: cleanText(raw.username, BLUEPRINT_LIMITS.usernameMax),
    photos,
    transactions: rows(raw.transactions)
      .filter((t) => cleanAmount(t.amount) > 0 && cleanDate(t.date))
      .map((t) => cleanTransaction(t.id, ownerId, t as Partial<TransactionItem>)),
    budgets: rows(raw.budgets).flatMap((b) => {
      const category = isOwnCategory(b.category) ? b.category : EXPENSE_CATEGORIES.find((c) => c === b.category);
      const limitAmount = cleanAmount(b.limitAmount);
      const month = typeof b.month === 'string' && /^\d{4}-\d{2}$/.test(b.month) ? b.month : null;
      return category && month && limitAmount > 0
        ? [{ id: ownBudgetId(category, month) ?? b.id, ownerId, category, limitAmount, month }]
        : [];
    }),
    goals,
    wealth: { ...wealth, transfers: wealth.transfers.filter((t) => known(t.from) && known(t.to)) },
  };
}

/**
 * Menambahkan isi `extra` yang belum ada; yang sudah ada di `current` tidak diubah. Saldo awal kedua akun utama
 * dijumlahkan hanya bila `extra` berasal dari tempat lain: bila ada isi yang sama, saldonya sudah terhitung.
 */
export function mergeData(current: UserData, extra: UserData): UserData {
  const add = <T extends { id: string }>(a: T[], b: T[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))];
  const main = current.wealth.accounts[0];
  const untouched = main.opening === 0 && main.name === 'Cash' && !main.number && current.transactions.length === 0;
  const known = new Set(idsOf(current));
  const theirIds = idsOf(extra);
  const foreign = theirIds.length > 0 && !theirIds.some((id) => known.has(id));
  const mainOpening = main.opening + (foreign ? extra.wealth.accounts[0].opening : 0);
  const { categories, translate } = mergeCategories({ ...current, categories: current.wealth.categories }, extra.wealth.categories);
  const moved = <T extends { category: Category }>(items: T[]) => items.map((x) => ({ ...x, category: translate(x.category) }));
  const budgetKey = (b: BudgetItem) => `${b.category}|${b.month}`;
  const taken = new Set(current.budgets.map(budgetKey));
  const theirs = activeBudgets(extra.budgets, categoryBook(extra.wealth.categories));
  return {
    transactions: add(current.transactions, moved(extra.transactions)),
    // Satu kategori hanya boleh punya satu batas per bulan
    budgets: add(
      current.budgets,
      moved(theirs)
        .filter((b) => !taken.has(budgetKey(b)) && taken.add(budgetKey(b)))
        .map((b) => ({ ...b, id: ownBudgetId(b.category, b.month) ?? b.id }))
    ),
    goals: add(current.goals, extra.goals),
    wealth: {
      accounts: add(
        [untouched ? extra.wealth.accounts[0] : { ...main, opening: mainOpening }, ...current.wealth.accounts.slice(1)],
        extra.wealth.accounts
      ),
      transfers: sortTransfers(add(current.wealth.transfers, extra.wealth.transfers)),
      items: add(current.wealth.items, extra.wealth.items),
      ...(categories.length ? { categories } : {}),
    },
  };
}

const isSeed = (id: string) => id.startsWith('seed-');
export const hasDemo = (transactions: TransactionItem[]) => transactions.some((t) => t.id.startsWith('seed-tx-'));

/** Belum ada isian apa pun: hanya akun utama yang masih bawaan. */
export function isBlank({ transactions, budgets, goals, wealth }: UserData): boolean {
  const { accounts, transfers, items, categories = [] } = wealth;
  const [main] = accounts;
  return (
    [transactions, budgets, goals, transfers, items, categories].every((list) => list.length === 0) &&
    accounts.length === 1 &&
    main.opening === 0 &&
    main.name === 'Cash' &&
    !main.number &&
    !main.holder
  );
}

/* ---------- Data contoh yang sudah diubah ----------
 * Contoh yang isinya diganti pengguna adalah catatannya sendiri. Tanggalnya tidak dibandingkan, karena
 * mengikuti hari contohnya dibuat.
 */

const OWNED = 'ubah-';
const owned = <T extends { id: string }>(item: T): T => ({ ...item, id: item.id.replace(/^seed-/, OWNED) });
/** Id contoh asal sebuah catatan; fotonya tersimpan memakai id itu. */
export const sampleIdOf = (id: string): string | null => (id.startsWith(OWNED) ? `seed-${id.slice(OWNED.length)}` : null);

function ownSamples({ transactions, budgets, wealth }: UserData) {
  const samples = new Map(createSeedTransactions().map((t) => [t.id, t]));
  const text = (t: TransactionItem) => {
    const { title, merchant, type, amount, category, paymentMethod, location, notes, itemsSummary } = cleanTransaction('', '', t);
    return JSON.stringify([title, merchant, type, amount, category, paymentMethod, location, notes, itemsSummary]);
  };
  const limits = new Map(createSeedBudgets().map((b) => [b.id, b]));
  const assets = new Map(createSeedWealth().items.map((i) => [i.id, i]));
  const worth = (i: WealthItem) => JSON.stringify([i.name, i.kind, i.values.map((v) => v.value)]);
  return {
    transactions: transactions.filter((t) => {
      const sample = samples.get(t.id);
      // Contoh dari versi lama belum menyebut akunnya
      return sample && (text(t) !== text(sample) || (t.accountId !== undefined && t.accountId !== sample.accountId));
    }),
    budgets: budgets.filter((b) => {
      const sample = limits.get(b.id);
      return sample && (b.limitAmount !== sample.limitAmount || b.category !== sample.category);
    }),
    isSampleAsset: (i: WealthItem) => assets.has(i.id) && worth(i) === worth(assets.get(i.id)!),
    isSampleAccount: (a: AccountItem) => {
      const sample = createSeedWealth().accounts.find((s) => s.id === a.id);
      if (!sample || sample.name !== a.name || sample.kind !== a.kind || sample.holder !== a.holder || sample.number !== a.number) return false;
      // Saldo akun contoh yang dihapus pindah ke akun utama
      const gone = a.id === MAIN_ACCOUNT ? Object.keys(SEED_OPENINGS).filter((id) => !wealth.accounts.some((x) => x.id === id)) : [];
      const openings = gone.reduce((sums, id) => sums.flatMap((sum) => SEED_OPENINGS[id].map((more) => sum + more)), [...SEED_OPENINGS[a.id]]);
      return openings.includes(a.opening);
    },
  };
}

/** Catatan buatan pengguna saja, tanpa data contoh yang belum diubahnya. */
export function withoutDemo(data: UserData): UserData {
  const { accounts } = data.wealth;
  const ids = [data.transactions, data.budgets, data.goals, data.wealth.transfers].flatMap((list) => list.map((x) => x.id));
  if (!ids.some(isSeed) && !accounts.some((a) => a.id.startsWith('contoh-'))) return data;

  const own = <T extends { id: string }>(items: T[], changed: T[] = []) =>
    items.flatMap((item) => (!isSeed(item.id) ? [item] : changed.includes(item) ? [owned(item)] : []));
  const mine = ownSamples(data);
  const transactions = own(data.transactions, mine.transactions);
  const transfers = own(data.wealth.transfers);
  const used = new Set([...transactions.map((t) => t.accountId), ...transfers.flatMap((t) => [t.from, t.to])]);
  // Saldo yang sudah dibetulkan pengguna tidak boleh bergeser saat catatan contohnya ditinggalkan
  const left = accountBalances(
    { accounts, transfers: data.wealth.transfers.filter((t) => isSeed(t.id)) },
    data.transactions.filter((t) => isSeed(t.id) && !mine.transactions.includes(t)),
    '9999-12-31'
  );
  return {
    transactions,
    budgets: own(data.budgets, mine.budgets),
    // Kantong contoh yang sudah diisi sendiri tetap ikut, tanpa isi contohnya
    goals: data.goals.flatMap((g) => {
      if (!isSeed(g.id)) return [g];
      return transfers.some((t) => [t.from, t.to].some((place) => pocketIdOf(place) === g.id)) ? [{ ...g, currentAmount: 0 }] : [];
    }),
    wealth: {
      accounts: accounts.flatMap((a) => {
        if (!mine.isSampleAccount(a)) return [{ ...a, opening: left.get(a.id) ?? a.opening }];
        return a.id === MAIN_ACCOUNT || used.has(a.id) ? [{ ...a, opening: 0 }] : [];
      }),
      transfers,
      items: data.wealth.items.filter((i) => !mine.isSampleAsset(i)),
      ...(data.wealth.categories ? { categories: data.wealth.categories } : {}),
    },
  };
}

/* ---------- Menyalin dari perangkat ke akun Google ---------- */

const listsOf = ({ transactions, budgets, goals, wealth }: UserData): { id: string }[][] => [
  transactions,
  budgets,
  goals,
  wealth.transfers,
  wealth.items,
  wealth.accounts.filter((a) => a.id !== MAIN_ACCOUNT),
];
export const idsOf = (data: UserData): string[] => listsOf(data).flatMap((list) => list.map((x) => x.id));

/** Yang sudah pernah disalin tidak disalin lagi, supaya yang kemudian dihapus dari akun tidak muncul kembali. */
export function withoutCopied(data: UserData, copied: ReadonlySet<string>): UserData {
  if (copied.size === 0) return data;
  const fresh = <T extends { id: string }>(items: T[]) => items.filter((x) => !copied.has(x.id));
  return {
    transactions: fresh(data.transactions),
    budgets: fresh(data.budgets),
    goals: fresh(data.goals),
    wealth: {
      ...data.wealth,
      // Saldo awal akun utama sudah ikut pada salinan pertama
      accounts: fresh(data.wealth.accounts).map((a) => (a.id === MAIN_ACCOUNT ? { ...a, opening: 0 } : a)),
      transfers: fresh(data.wealth.transfers),
      items: fresh(data.wealth.items),
    },
  };
}
