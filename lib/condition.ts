import { accountBalances, overdraftOf, savedAmount } from './accounts';
import { categoryBook } from './categories';
import {
  computeBudgetOverview,
  computeCategoryBreakdown,
  computeSummary,
  filterByPeriod,
  formatRupiah,
  getMonthKey,
  untilToday,
} from './finance-utils';
import { shiftMonth, wealthValueAt } from './insights';
import type { AppTab, BudgetItem, TransactionItem, WealthData } from './types';

export type ConditionMood = 'kacau' | 'waspada' | 'cukup' | 'aman' | 'mantap' | 'baru';
export type SignalTone = 'bad' | 'warn' | 'ok' | 'good';

export interface Signal {
  id: 'saldo' | 'arus' | 'anggaran' | 'bulan' | 'minus' | 'utang';
  tone: SignalTone;
  text: string;
  /** Halaman untuk menindaklanjutinya */
  tab: AppTab;
}

export interface Condition {
  mood: ConditionMood;
  title: string;
  note: string;
  /** Yang paling perlu perhatian lebih dulu */
  signals: Signal[];
}

const TITLES: Record<ConditionMood, { title: string; note: string }> = {
  kacau: { title: 'Keuangan Anda sedang kacau', note: 'Tenang, benahi satu per satu mulai dari yang teratas.' },
  waspada: { title: 'Hati-hati, ada yang perlu dijaga', note: 'Belum gawat kalau segera ditangani.' },
  cukup: { title: 'Cukup aman, tinggal dirapikan', note: 'Sedikit lagi keuangan Anda benar-benar longgar.' },
  aman: { title: 'Keuangan Anda aman', note: 'Pertahankan kebiasaan ini.' },
  mantap: { title: 'Mantap, keuangan Anda sehat sekali', note: 'Saldo tebal dan pengeluaran terkendali.' },
  baru: { title: 'Catatannya masih sedikit', note: 'Catat rutin selama seminggu supaya penilaiannya tepat.' },
};

const ORDER: Record<SignalTone, number> = { bad: 0, warn: 1, ok: 2, good: 3 };

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
const names = (list: string[]) =>
  list.length < 3 ? list.join(' dan ') : `${list.slice(0, 2).join(', ')}, dan ${list.length - 2} lainnya`;

/** "sekitar 12 hari", "sekitar 2,4 bulan", atau "lebih dari 2 tahun" */
function howLong(months: number): string {
  if (months > 24) return 'lebih dari 2 tahun';
  if (months < 1) return `sekitar ${Math.max(1, Math.floor(months * 30))} hari`;
  if (months >= 6) return `sekitar ${Math.floor(months)} bulan`;
  return `sekitar ${(Math.floor(months * 10) / 10).toLocaleString('id-ID')} bulan`;
}

/**
 * Menilai keadaan keuangan sekarang dari saldo, arus uang tiga bulan terakhir, belanja dan
 * anggaran bulan ini, serta utang. Dihitung di perangkat dengan aturan tetap, dari angka yang
 * sama dengan yang tampil di halaman lain.
 */
export function readCondition(
  { transactions, budgets, wealth }: { transactions: TransactionItem[]; budgets: BudgetItem[]; wealth: WealthData },
  today: string
): Condition {
  const past = untilToday(transactions, today);
  const recent = filterByPeriod(past, '3m', today);
  const { totalIncome, totalExpense, netBalance, savingsRate } = computeSummary(recent);
  const now = dayNumber(today);
  const first = past.reduce((min, t) => (t.date < min ? t.date : min), today);
  const recentFirst = recent.reduce((min, t) => (t.date < min ? t.date : min), today);

  const balances = accountBalances(wealth, past, today);
  const balance = [...balances.values()].reduce((sum, v) => sum + v, 0);
  // Belanja minggu pertama tidak boleh dikalikan empat, jadi paling sedikit dianggap sebulan
  const monthly = totalExpense / (Math.max(30, now - dayNumber(recentFirst) + 1) / 30);
  // Uang yang dipindah ke kantong tabungan tetap milik pengguna, jadi menabung tidak memperburuk keadaan
  const saved = savedAmount(untilToday(wealth.transfers, today));
  const money = Math.max(0, balance) + saved;
  const lasts = monthly > 0 ? money / monthly : null;

  // Dari beberapa catatan saja, rata-rata sebulan hanya tebakan dan tidak boleh ditampilkan
  const few = recent.length < 5 || now - dayNumber(first) < 6;

  const signals: Signal[] = [];
  const add = (id: Signal['id'], tone: SignalTone, tab: AppTab, text: string) => signals.push({ id, tone, tab, text });

  /* Saldo dan berapa lama cukupnya */
  if (balance < 0) {
    add('saldo', 'bad', 'accounts', `Total saldo minus ${formatRupiah(-balance)}. Isi saldo awal akun bila belum, atau catat uang masuk.`);
  } else if (money <= 0) {
    add('saldo', 'bad', 'accounts', 'Total saldo Rp 0. Isi saldo awal akun bila belum, atau catat uang masuk.');
  } else if (lasts === null || few) {
    add('saldo', 'ok', 'accounts', `Saldo sekarang ${formatRupiah(balance)}. Pastikan saldo awal tiap akun sudah benar.`);
  } else {
    const tone = lasts >= 3 ? 'good' : lasts >= 1 ? 'ok' : netBalance >= 0 ? 'warn' : 'bad';
    add('saldo', tone, 'accounts', `${saved > 0 ? 'Saldo dan tabungan' : 'Saldo'} cukup untuk ${howLong(lasts)}. Rata-rata keluar ${formatRupiah(monthly, true)} sebulan.`);
  }

  /* Uang masuk dibanding uang keluar */
  if (few) {
    // Belum bisa dibandingkan
  } else if (totalIncome === 0 && totalExpense > 0) {
    add('arus', 'warn', 'reports', `Dalam 3 bulan terakhir keluar ${formatRupiah(totalExpense)}, tetapi belum ada uang masuk.`);
  } else if (netBalance < 0) {
    add('arus', (lasts ?? 0) >= 3 ? 'warn' : 'bad', 'reports', `Dalam 3 bulan terakhir, uang keluar melebihi uang masuk ${formatRupiah(-netBalance)}.`);
  } else if (totalIncome > 0) {
    const kept = `Dalam 3 bulan terakhir, ${formatRupiah(netBalance)} atau ${savingsRate}% uang masuk tidak terpakai`;
    if (savingsRate >= 20) add('arus', 'good', 'reports', `${kept}.`);
    else add('arus', savingsRate >= 10 ? 'ok' : 'warn', 'reports', `${kept}, masih di bawah target 20%.`);
  }

  /* Akun yang minus walau totalnya tidak */
  const overdraft = overdraftOf(balances);
  if (overdraft > 0 && balance >= 0) {
    const minus = wealth.accounts.filter((a) => balances.get(a.id)! < 0).map((a) => a.name);
    add('minus', 'warn', 'accounts', `Saldo ${names(minus)} minus ${formatRupiah(overdraft)}. Isi dari akun lain supaya tidak menjadi utang.`);
  }
  const worth = (kind: 'asset' | 'debt') =>
    wealth.items.filter((i) => i.kind === kind).reduce((sum, i) => sum + wealthValueAt(i, today), 0);
  const debts = worth('debt');
  if (debts > 0 && debts > money + worth('asset')) {
    add('utang', 'warn', 'reports', `Utang ${formatRupiah(debts)} lebih besar daripada seluruh saldo, tabungan, dan aset.`);
  }

  /* Anggaran bulan ini */
  const categories = categoryBook(wealth.categories);
  const month = getMonthKey(today);
  const { statuses } = computeBudgetOverview(budgets, past, month);
  const over = statuses.filter((s) => s.status === 'exceeded');
  const near = statuses.filter((s) => s.status === 'warning');
  if (over.length > 0) {
    const total = over.reduce((sum, s) => sum - s.remaining, 0);
    add('anggaran', 'warn', 'budgets', `Anggaran ${names(over.map((s) => categories.name(s.budget.category)))} bulan ini lewat ${formatRupiah(total)}.`);
  } else if (near.length > 0) {
    const left = near.reduce((sum, s) => sum + s.remaining, 0);
    add('anggaran', 'ok', 'budgets', `Anggaran ${names(near.map((s) => categories.name(s.budget.category)))} ${left > 0 ? `hampir habis, tinggal ${formatRupiah(left)}` : 'sudah terpakai semua'}.`);
  } else if (statuses.length > 0) {
    add('anggaran', 'good', 'budgets', `Semua anggaran bulan ini masih aman (${statuses.length} kategori).`);
  } else {
    const top = computeCategoryBreakdown(recent)[0];
    if (top) add('anggaran', 'ok', 'budgets', `Belum ada batas anggaran. Mulai dari ${categories.name(top.category)}, pos terbesar Anda.`);
  }

  /* Belanja bulan ini dibanding bulan lalu sampai tanggal yang sama */
  const day = Number(today.slice(8));
  const before = shiftMonth(month, -1);
  if (day >= 5 && first <= `${before}-01`) {
    const spent = (from: string, to: string) =>
      past.reduce((sum, t) => (t.type === 'expense' && t.date >= from && t.date <= to ? sum + t.amount : sum), 0);
    const current = spent(`${month}-01`, today);
    const previous = spent(`${before}-01`, `${before}-${today.slice(8)}`);
    if (previous > 0) {
      const change = Math.round(((current - previous) / previous) * 100);
      const start = `Bulan ini keluar ${formatRupiah(current)},`;
      const than = `daripada bulan lalu sampai tanggal ${day}.`;
      if (change > 5) add('bulan', change > 20 ? 'warn' : 'ok', 'reports', `${start} ${change}% lebih besar ${than}`);
      else if (change < -5) add('bulan', 'good', 'reports', `${start} ${-change}% lebih hemat ${than}`);
      else add('bulan', 'ok', 'reports', `${start} hampir sama dengan bulan lalu sampai tanggal ${day}.`);
    }
  }

  const tone = (id: Signal['id']) => signals.find((s) => s.id === id)?.tone;
  const warned = (...ids: Signal['id'][]) => ids.filter((id) => tone(id) === 'warn').length;
  const serious = warned('saldo', 'arus', 'minus', 'utang');
  const minor = warned('anggaran', 'bulan');

  // Anggaran yang lewat tidak perlu membuat cemas selama saldo dan tabungannya kuat
  const strong = tone('saldo') === 'good' && tone('arus') === 'good';

  let mood: ConditionMood;
  if (few) mood = 'baru';
  else if (signals.some((s) => s.tone === 'bad')) mood = 'kacau';
  else if (serious > 0 || (minor > 1 && !strong)) mood = 'waspada';
  else if (minor > 0 || (tone('saldo') !== 'good' && tone('arus') !== 'good')) mood = 'cukup';
  else if (tone('arus') === 'good' && lasts !== null && lasts >= 6) mood = 'mantap';
  else mood = 'aman';

  return { mood, ...TITLES[mood], signals: signals.sort((a, b) => ORDER[a.tone] - ORDER[b.tone]).slice(0, 4) };
}
