import { MAIN_ACCOUNT, emptyWealth, pocketIdOf, readWealth, sortTransfers } from './accounts';
import { activeBudgets, categoryBook, mergeCategories, ownBudgetId } from './categories';
import { cleanAmount, cleanDate, cleanText, cleanTransaction, isOwnCategory } from './clean';
import { SEED_CASH } from './seed-data';
import {
  BLUEPRINT_LIMITS,
  EXPENSE_CATEGORIES,
  type BudgetItem,
  type Category,
  type GoalColor,
  type GoalItem,
  type TransactionItem,
  type WealthData,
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

/** Menambahkan isi `extra` yang belum ada; yang sudah ada di `current` tidak diubah. */
export function mergeData(current: UserData, extra: UserData): UserData {
  const add = <T extends { id: string }>(a: T[], b: T[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))];
  const main = current.wealth.accounts[0];
  const untouched = main.opening === 0 && main.name === 'Cash' && !main.number && current.transactions.length === 0;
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
        [untouched ? extra.wealth.accounts[0] : main, ...current.wealth.accounts.slice(1)],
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

/** Catatan buatan pengguna saja, tanpa data contoh yang belum diubahnya. */
export function withoutDemo(data: UserData): UserData {
  const own = <T extends { id: string }>(items: T[]) => items.filter((item) => !isSeed(item.id));
  const transactions = own(data.transactions);
  const transfers = own(data.wealth.transfers);
  const used = new Set([...transactions.map((t) => t.accountId), ...transfers.flatMap((t) => [t.from, t.to])]);
  return {
    transactions,
    budgets: own(data.budgets),
    // Kantong contoh yang sudah diisi sendiri tetap ikut, tanpa isi contohnya
    goals: data.goals.flatMap((g) => {
      if (!isSeed(g.id)) return [g];
      return transfers.some((t) => [t.from, t.to].some((place) => pocketIdOf(place) === g.id)) ? [{ ...g, currentAmount: 0 }] : [];
    }),
    wealth: {
      accounts: data.wealth.accounts
        .filter((a) => !a.id.startsWith('contoh-') || used.has(a.id))
        .map((a) =>
          a.id.startsWith('contoh-') || (a.id === MAIN_ACCOUNT && a.opening === SEED_CASH) ? { ...a, opening: 0 } : a
        ),
      transfers,
      items: data.wealth.items.filter((i) => !['wealth-reksadana', 'wealth-motor', 'wealth-laptop'].includes(i.id)),
      ...(data.wealth.categories ? { categories: data.wealth.categories } : {}),
    },
  };
}
