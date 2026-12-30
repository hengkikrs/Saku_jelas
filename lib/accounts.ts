import { readCategories } from './categories';
import { cleanAmount, cleanDate, cleanText, cleanTime } from './clean';
import {
  BLUEPRINT_LIMITS,
  type AccountItem,
  type AccountKind,
  type PaymentMethod,
  type TransactionItem,
  type TransferItem,
  type WealthData,
  type WealthItem,
} from './types';

/** Akun utama menampung semua catatan yang tidak menyebut akun, jadi tidak bisa dihapus. */
export const MAIN_ACCOUNT = 'utama';

export const ACCOUNT_KINDS: Record<
  AccountKind,
  { label: string; suggestions: readonly string[]; method: PaymentMethod; color: string }
> = {
  bank: {
    label: 'Bank',
    suggestions: ['BRI', 'BCA', 'Mandiri', 'BNI', 'BSI', 'SeaBank', 'Bank Jago'],
    method: 'Transfer Bank',
    color: '#7fb0bd',
  },
  ewallet: {
    label: 'E-wallet',
    suggestions: ['OVO', 'GoPay', 'DANA', 'ShopeePay', 'LinkAja'],
    method: 'E-Wallet',
    color: '#a88bb5',
  },
  cash: { label: 'Tunai', suggestions: ['Cash', 'Dompet', 'Celengan'], method: 'Tunai', color: '#90b799' },
  other: { label: 'Lainnya', suggestions: ['Tabungan emas', 'Koperasi'], method: 'Transfer Bank', color: '#ecb955' },
};

const mainAccount = (opening = 0): AccountItem => ({
  id: MAIN_ACCOUNT,
  name: 'Cash',
  kind: 'cash',
  holder: '',
  number: '',
  opening,
});

export function emptyWealth(): WealthData {
  return { accounts: [mainAccount()], transfers: [], items: [] };
}

const isId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value);
const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : [];

/**
 * Merapikan data dari penyimpanan atau berkas cadangan. Versi lama hanya punya
 * `openingBalance`; nilainya menjadi saldo awal akun utama. null: bukan data akun.
 */
export function readWealth(raw: unknown): WealthData | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (!Array.isArray(data.items) && !Array.isArray(data.accounts)) return null;

  const accounts: AccountItem[] = [];
  for (const a of list(data.accounts)) {
    if (!isId(a.id) || a.id.length > 24 || accounts.some((b) => b.id === a.id)) continue;
    accounts.push({
      id: a.id,
      name: cleanText(a.name, BLUEPRINT_LIMITS.accountNameMax) || 'Akun',
      kind: typeof a.kind === 'string' && a.kind in ACCOUNT_KINDS ? (a.kind as AccountKind) : 'other',
      holder: cleanText(a.holder, BLUEPRINT_LIMITS.accountNameMax),
      number: cleanText(a.number, BLUEPRINT_LIMITS.accountNumberMax),
      opening: Math.round(Number(a.opening)) || 0,
    });
  }
  const main = accounts.find((a) => a.id === MAIN_ACCOUNT) ?? mainAccount(Math.round(Number(data.openingBalance)) || 0);
  const ordered = [main, ...accounts.filter((a) => a !== main)];
  const known = new Set(ordered.map((a) => a.id));

  const transfers: TransferItem[] = [];
  for (const t of list(data.transfers)) {
    const amount = cleanAmount(t.amount);
    const date = cleanDate(t.date);
    if (!isId(t.id) || !date || amount <= 0 || t.from === t.to) continue;
    if (!known.has(String(t.from)) || !known.has(String(t.to))) continue;
    transfers.push({
      id: t.id,
      from: String(t.from),
      to: String(t.to),
      amount,
      date,
      time: cleanTime(t.time),
      notes: cleanText(t.notes, BLUEPRINT_LIMITS.notesMax),
    });
  }

  const items: WealthItem[] = [];
  for (const i of list(data.items)) {
    const values = list(i.values)
      .map((v) => ({ date: cleanDate(v.date) ?? '', value: cleanAmount(v.value) }))
      .filter((v) => v.date)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!isId(i.id) || values.length === 0) continue;
    items.push({
      id: i.id,
      name: cleanText(i.name, BLUEPRINT_LIMITS.goalNameMax) || 'Aset',
      kind: i.kind === 'debt' ? 'debt' : 'asset',
      values,
    });
  }
  const categories = readCategories(data.categories);
  return { accounts: ordered, transfers: sortTransfers(transfers), items, ...(categories.length ? { categories } : {}) };
}

export const sortTransfers = (transfers: TransferItem[]) =>
  [...transfers].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));

/** Akun sebuah catatan; akun yang sudah dihapus jatuh ke akun utama. */
export function accountOf(tx: Pick<TransactionItem, 'accountId'>, accounts: AccountItem[]): AccountItem | undefined {
  return accounts.find((a) => a.id === tx.accountId) ?? accounts[0];
}

export function transferLabel(transfer: Pick<TransferItem, 'from' | 'to'>, accounts: AccountItem[]): string {
  const name = (id: string) => accountOf({ accountId: id }, accounts)?.name ?? 'Akun';
  return `${name(transfer.from)} ke ${name(transfer.to)}`;
}

/** Saldo tiap akun pada tanggal itu. Catatan bertanggal sesudahnya belum dihitung. */
export function accountBalances(
  wealth: Pick<WealthData, 'accounts' | 'transfers'>,
  transactions: TransactionItem[],
  date: string
): Map<string, number> {
  const balance = new Map(wealth.accounts.map((a) => [a.id, a.opening]));
  const add = (id: string, amount: number) => balance.set(id, (balance.get(id) ?? 0) + amount);
  for (const t of transactions) {
    const account = accountOf(t, wealth.accounts);
    if (account && t.date <= date) add(account.id, t.type === 'income' ? t.amount : -t.amount);
  }
  for (const t of wealth.transfers) {
    if (t.date > date) continue;
    add(t.from, -t.amount);
    add(t.to, t.amount);
  }
  return balance;
}

const PAID_FROM: Record<PaymentMethod, readonly AccountKind[]> = {
  Tunai: ['cash'],
  QRIS: ['ewallet', 'bank'],
  'E-Wallet': ['ewallet', 'bank'],
  'Transfer Bank': ['bank', 'ewallet'],
  'Kartu Debit': ['bank'],
  'Kartu Kredit': ['bank'],
};

/** Akun yang paling mungkin dipakai membayar: jenisnya cocok, dan sebisanya yang saldonya cukup. */
export function guessAccount(accounts: AccountItem[], balances: Map<string, number>, method: PaymentMethod, amount: number): AccountItem {
  const fits = PAID_FROM[method].flatMap((kind) => accounts.filter((a) => a.kind === kind));
  return fits.find((a) => (balances.get(a.id) ?? 0) >= amount) ?? fits[0] ?? accounts[0];
}

/** Saldo minus berarti uangnya dipinjam dulu, jadi dihitung sebagai utang sampai saldonya terisi lagi. */
export const overdraftOf = (balances: Map<string, number>): number =>
  [...balances.values()].reduce((sum, v) => sum + Math.max(0, -v), 0);

export interface Shortage {
  account: AccountItem;
  /** Saldo sebelum uang ini keluar */
  balance: number;
  amount: number;
  /** Bagian yang tidak tertutup saldonya */
  short: number;
  /** Akun lain yang cukup untuk menutup kekurangannya, saldo terbesar lebih dulu */
  sources: { account: AccountItem; balance: number }[];
}

/**
 * Kekurangan saldo bila uang ini keluar dari akunnya, atau null bila cukup. `replacing`
 * adalah catatan yang sedang diubah: tidak ditanya lagi kalau perubahannya tidak menambah minus.
 */
export function findShortage(
  wealth: Pick<WealthData, 'accounts' | 'transfers'>,
  transactions: TransactionItem[],
  spend: { accountId?: string; to?: string; amount: number; date: string },
  today: string,
  replacing?: string
): Shortage | null {
  const date = spend.date > today ? spend.date : today;
  const account = accountOf(spend, wealth.accounts);
  if (!account) return null;
  const now = accountBalances(wealth, transactions, date);
  const before = replacing
    ? accountBalances(
        { accounts: wealth.accounts, transfers: wealth.transfers.filter((t) => t.id !== replacing) },
        transactions.filter((t) => t.id !== replacing),
        date
      )
    : now;
  const balance = before.get(account.id) ?? 0;
  const after = balance - spend.amount;
  if (after >= 0 || (replacing && after >= (now.get(account.id) ?? 0))) return null;
  const short = Math.min(spend.amount, -after);
  return {
    account,
    balance,
    amount: spend.amount,
    short,
    sources: wealth.accounts
      .filter((a) => a.id !== account.id && a.id !== spend.to)
      .map((a) => ({ account: a, balance: before.get(a.id) ?? 0 }))
      .filter((s) => s.balance >= short)
      .sort((a, b) => b.balance - a.balance),
  };
}

export type AccountInput = Omit<AccountItem, 'id' | 'opening'> & { balance: number };

/** Menyimpan akun baru atau perubahan; nominal yang diketik adalah saldo saat ini. */
export function saveAccount(
  wealth: WealthData,
  transactions: TransactionItem[],
  date: string,
  id: string,
  { balance, ...input }: AccountInput
): WealthData {
  const existing = wealth.accounts.find((a) => a.id === id);
  if (!existing) return { ...wealth, accounts: [...wealth.accounts, { id, ...input, opening: balance }] };
  const now = accountBalances(wealth, transactions, date).get(id) ?? 0;
  const next = { ...existing, ...input, opening: existing.opening + balance - now };
  return { ...wealth, accounts: wealth.accounts.map((a) => (a.id === id ? next : a)) };
}

/** Saldo dan catatan akun yang dihapus pindah ke akun utama, jadi total uangnya tidak berubah. */
export function removeAccount(wealth: WealthData, id: string): WealthData {
  const gone = wealth.accounts.find((a) => a.id === id);
  if (!gone || id === MAIN_ACCOUNT) return wealth;
  const move = (account: string) => (account === id ? MAIN_ACCOUNT : account);
  return {
    ...wealth,
    accounts: wealth.accounts
      .filter((a) => a.id !== id)
      .map((a) => (a.id === MAIN_ACCOUNT ? { ...a, opening: a.opening + gone.opening } : a)),
    transfers: wealth.transfers
      .map((t) => ({ ...t, from: move(t.from), to: move(t.to) }))
      .filter((t) => t.from !== t.to),
  };
}
