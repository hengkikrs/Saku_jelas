import { EXPENSE_CATEGORIES, type ExpenseCategory } from './types';

/* Enam belas tipe keuangan. Dipakai di aplikasi dan di server, jadi tidak boleh bergantung pada browser. */

/* ---------- Angka yang dinilai ---------- */

/** Satu-satunya hal yang dikirim ke AI: angka. Nama toko, catatan, dan lokasi tidak punya tempat di sini. */
export const FACTS = {
  days: ['Lama rekaman yang dinilai', 'hari'],
  transactions: ['Jumlah catatan', 'catatan'],
  recordedDays: ['Hari yang ada catatannya', '%'],
  expensePerWeek: ['Pengeluaran tercatat per minggu', 'kali'],
  detailed: ['Catatan yang punya keterangan atau daftar barang', '%'],
  income: ['Pemasukan per 30 hari', 'Rp'],
  expense: ['Pengeluaran per 30 hari', 'Rp'],
  savingsRate: ['Sisa uang dibanding pemasukan', '%'],
  investIncome: ['Porsi pemasukan dari investasi dan bonus', '%'],
  incomeSources: ['Sumber pemasukan', 'sumber'],
  surplusPeriods: ['Periode 30 hari yang tidak minus', '%'],
  needs: ['Porsi kebutuhan (selain makanan, minuman, dan hiburan)', '%'],
  lifestyle: ['Porsi makanan, minuman, dan hiburan', '%'],
  fun: ['Porsi hiburan', '%'],
  household: ['Porsi rumah, tagihan, pendidikan, dan kesehatan', '%'],
  other: ['Porsi kategori Lainnya', '%'],
  categories: ['Kategori pengeluaran yang dipakai', 'kategori'],
  weekend: ['Belanja akhir pekan, di luar rumah dan tagihan', '%'],
  late: ['Pengeluaran antara pukul 21.00 dan 04.00', '%'],
  swing: ['Naik turun belanja mingguan dari rata-ratanya', '%'],
  trend: ['Perubahan belanja harian, paruh akhir dibanding paruh awal', '%'],
  places: ['Tempat belanja berbeda per 30 hari', 'tempat'],
  newPlaces: ['Tempat yang baru sekali didatangi', '%'],
  regions: ['Wilayah tempat berbelanja', 'wilayah'],
  bills: ['Pembayaran rumah dan tagihan per 30 hari', 'kali'],
  methods: ['Cara bayar yang dipakai', 'cara'],
  promos: ['Catatan dengan diskon, promo, atau cashback', 'catatan'],
  family: ['Porsi pengeluaran untuk keluarga', '%'],
  giving: ['Porsi sedekah, donasi, dan hadiah', '%'],
  givingTimes: ['Berbagi per 30 hari', 'kali'],
  invested: ['Uang yang diinvestasikan dibanding pemasukan', '%'],
  budgets: ['Kategori yang punya batas anggaran', 'kategori'],
  budgetsKept: ['Batas anggaran bulan ini yang masih terjaga', '%'],
  budgetUsed: ['Anggaran bulan ini yang sudah terpakai', '%'],
  unplanned: ['Pengeluaran di kategori tanpa batas anggaran', '%'],
  goals: ['Kantong tabungan', 'kantong'],
  goalsDated: ['Kantong tabungan yang punya tenggat', 'kantong'],
  goalsLong: ['Kantong tabungan dengan tenggat lebih dari setahun', 'kantong'],
  goalProgress: ['Kantong tabungan yang sudah terisi', '%'],
  goalSize: ['Total target tabungan dibanding pengeluaran sebulan', 'kali'],
  assets: ['Aset tercatat di luar rekening', 'aset'],
  debt: ['Utang dibanding pemasukan sebulan', '%'],
  accounts: ['Akun yang dipakai', 'akun'],
  transfers: ['Pindah uang antar akun', 'kali'],
} as const satisfies Record<string, readonly [label: string, unit: string]>;

export type FactKey = keyof typeof FACTS;
export const FACT_KEYS = Object.keys(FACTS) as FactKey[];

/** null berarti belum bisa dihitung, misalnya sisa uang saat belum ada pemasukan. */
export type MoneyFacts = Record<FactKey, number | null> & {
  /** Per 30 hari, dari yang terbesar */
  spending: { category: ExpenseCategory; monthly: number; limit: number | null }[];
  /** Pemasukan dan pengeluaran tiap 30 hari, dari yang terlama */
  periods: { income: number; expense: number }[];
};

export const MIN_TRANSACTIONS = 10;
export const MIN_DAYS = 7;

export const enoughFacts = (f: MoneyFacts) => (f.transactions ?? 0) >= MIN_TRANSACTIONS && (f.days ?? 0) >= MIN_DAYS;

const amount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(-1e12, Math.min(1e12, Math.round(value * 10) / 10)) : null;

/** Memeriksa kiriman dari browser: hanya angka yang dikenal yang diteruskan. */
export function readFacts(raw: unknown): MoneyFacts | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const given = raw as Record<string, unknown>;
  const rows = (key: string) => (Array.isArray(given[key]) ? (given[key] as Record<string, unknown>[]) : []);
  const facts = Object.fromEntries(FACT_KEYS.map((key) => [key, amount(given[key])])) as Record<FactKey, number | null>;
  return {
    ...facts,
    spending: EXPENSE_CATEGORIES.flatMap((category) => {
      const row = rows('spending').find((r) => r?.category === category);
      const monthly = amount(row?.monthly);
      return monthly === null ? [] : [{ category, monthly, limit: amount(row?.limit) }];
    }).sort((a, b) => b.monthly - a.monthly),
    periods: rows('periods')
      .slice(-3)
      .map((p) => ({ income: amount(p?.income) ?? 0, expense: amount(p?.expense) ?? 0 })),
  };
}

const plain = (value: number, digits = 1) => value.toLocaleString('id-ID', { maximumFractionDigits: digits });

export function formatFact(key: FactKey, value: number | null): string {
  if (value === null) return 'belum ada data';
  const unit = FACTS[key][1];
  if (unit === 'Rp') return `Rp ${plain(value, 0)}`;
  return unit === '%' ? `${plain(value, 0)}%` : `${plain(value)} ${unit}`;
}

/* ---------- Tipe dan kriterianya ---------- */

/** Terpenuhi penuh saat angkanya mencapai `full`, belum sama sekali saat masih di `none`. */
interface Rule {
  text: string;
  fact: FactKey;
  none: number;
  full: number;
}

const rule = (text: string, fact: FactKey, none: number, full: number): Rule => ({ text, fact, none, full });

export const MONEY_TYPES = [
  {
    id: 'planner',
    name: 'The Planner',
    tagline: 'Uang sudah dibagi sebelum dipakai.',
    rules: [
      rule('Punya batas anggaran di 4 kategori atau lebih', 'budgets', 0, 4),
      rule('Semua batas anggaran bulan ini terjaga', 'budgetsKept', 50, 100),
      rule('Punya 2 kantong tabungan dengan tenggat', 'goalsDated', 0, 2),
    ],
  },
  {
    id: 'strategist',
    name: 'The Strategist',
    tagline: 'Setiap rupiah punya tempat dan tugasnya.',
    rules: [
      rule('Menyisihkan 20% pemasukan atau lebih', 'savingsRate', 0, 20),
      rule('Memindahkan uang antar akun 3 kali atau lebih', 'transfers', 0, 3),
      rule('Punya 2 aset atau lebih di luar rekening', 'assets', 0, 2),
    ],
  },
  {
    id: 'saver',
    name: 'The Saver',
    tagline: 'Menyimpan dulu, belanja belakangan.',
    rules: [
      rule('Menyisihkan 35% pemasukan atau lebih', 'savingsRate', 10, 35),
      rule('Kantong tabungan sudah terisi 60% atau lebih', 'goalProgress', 0, 60),
      rule('Hiburan 5% pengeluaran atau kurang', 'fun', 15, 5),
    ],
  },
  {
    id: 'enjoyer',
    name: 'The Enjoyer',
    tagline: 'Uang ada untuk dinikmati.',
    rules: [
      rule('Makanan, minuman, dan hiburan 45% pengeluaran atau lebih', 'lifestyle', 20, 45),
      rule('Hiburan 12% pengeluaran atau lebih', 'fun', 2, 12),
      rule('45% belanja terjadi di akhir pekan', 'weekend', 28, 45),
    ],
  },
  {
    id: 'explorer',
    name: 'The Explorer',
    tagline: 'Selalu ada tempat baru untuk dicoba.',
    rules: [
      rule('Belanja di 15 tempat berbeda per 30 hari', 'places', 5, 15),
      rule('Belanja di 5 wilayah atau lebih', 'regions', 1, 5),
      rule('80% tempatnya baru sekali didatangi', 'newPlaces', 40, 80),
    ],
  },
  {
    id: 'investor',
    name: 'The Investor',
    tagline: 'Uang diajak bekerja.',
    rules: [
      rule('Menginvestasikan 10% pemasukan atau lebih', 'invested', 0, 10),
      rule('Punya 3 aset atau lebih di luar rekening', 'assets', 0, 3),
      rule('10% pemasukan datang dari investasi atau bonus', 'investIncome', 0, 10),
    ],
  },
  {
    id: 'provider',
    name: 'The Provider',
    tagline: 'Rumah dan keluarga selalu didahulukan.',
    rules: [
      rule('Rumah, tagihan, pendidikan, dan kesehatan 50% pengeluaran atau lebih', 'household', 25, 50),
      rule('Pengeluaran untuk keluarga 15% atau lebih', 'family', 0, 15),
      rule('Membayar rumah dan tagihan 3 kali per 30 hari', 'bills', 0, 3),
    ],
  },
  {
    id: 'minimalist',
    name: 'The Minimalist',
    tagline: 'Sedikit transaksi, sedikit yang dipikirkan.',
    rules: [
      rule('Paling banyak 3 pengeluaran per minggu', 'expensePerWeek', 9, 3),
      rule('Memakai 4 kategori atau kurang', 'categories', 8, 4),
      rule('Paling banyak 5 tempat belanja per 30 hari', 'places', 12, 5),
    ],
  },
  {
    id: 'spontaneous',
    name: 'The Spontaneous',
    tagline: 'Belanja mengikuti suasana hati.',
    rules: [
      rule('Belanja mingguan naik turun 70% atau lebih', 'swing', 30, 70),
      rule('60% pengeluaran di kategori tanpa batas anggaran', 'unplanned', 10, 60),
      rule('20% pengeluaran terjadi larut malam', 'late', 3, 20),
    ],
  },
  {
    id: 'balancer',
    name: 'The Balancer',
    tagline: 'Kebutuhan, kesenangan, dan tabungan sama-sama kebagian.',
    rules: [
      rule('Menyisihkan 20% pemasukan atau lebih', 'savingsRate', 0, 20),
      rule('Makanan, minuman, dan hiburan 40% pengeluaran atau kurang', 'lifestyle', 65, 40),
      rule('Belanja mingguan naik turun 35% atau kurang', 'swing', 80, 35),
    ],
  },
  {
    id: 'optimizer',
    name: 'The Optimizer',
    tagline: 'Selalu menemukan cara yang lebih hemat.',
    rules: [
      rule('Belanja harian turun 15% atau lebih', 'trend', 0, -15),
      rule('5 catatan atau lebih memakai diskon, promo, atau cashback', 'promos', 0, 5),
      rule('Anggaran bulan ini terpakai 80% atau kurang', 'budgetUsed', 110, 80),
    ],
  },
  {
    id: 'giver',
    name: 'The Giver',
    tagline: 'Berbagi sudah jadi pos tetap.',
    rules: [
      rule('Sedekah, donasi, dan hadiah 5% pengeluaran atau lebih', 'giving', 0, 5),
      rule('Berbagi 3 kali per 30 hari atau lebih', 'givingTimes', 0, 3),
      rule('Tetap ada sisa uang setelah berbagi', 'savingsRate', -20, 5),
    ],
  },
  {
    id: 'essentialist',
    name: 'The Essentialist',
    tagline: 'Yang penting dulu, yang lain menyusul.',
    rules: [
      rule('Kebutuhan 80% pengeluaran atau lebih', 'needs', 55, 80),
      rule('Hiburan 3% pengeluaran atau kurang', 'fun', 12, 3),
      rule('Kategori Lainnya 5% atau kurang', 'other', 25, 5),
    ],
  },
  {
    id: 'adaptive',
    name: 'The Adaptive',
    tagline: 'Keadaan berubah, keuangannya ikut menyesuaikan.',
    rules: [
      rule('Punya 3 sumber pemasukan atau lebih', 'incomeSources', 1, 3),
      rule('Tidak pernah minus di tiap periode 30 hari', 'surplusPeriods', 33, 100),
      rule('Memakai 4 cara bayar atau lebih', 'methods', 1, 4),
    ],
  },
  {
    id: 'visionary',
    name: 'The Visionary',
    tagline: 'Melihat jauh ke depan.',
    rules: [
      rule('Punya kantong tabungan bertenggat lebih dari setahun', 'goalsLong', 0, 1),
      rule('Total target 12 kali pengeluaran sebulan atau lebih', 'goalSize', 2, 12),
      rule('Punya 2 aset atau lebih di luar rekening', 'assets', 0, 2),
    ],
  },
  {
    id: 'tracker',
    name: 'The Tracker',
    tagline: 'Tidak ada rupiah yang lewat tanpa dicatat.',
    rules: [
      rule('Mencatat di 80% hari atau lebih', 'recordedDays', 35, 80),
      rule('80% catatan punya keterangan atau daftar barang', 'detailed', 20, 80),
      rule('Mencatat 10 pengeluaran per minggu atau lebih', 'expensePerWeek', 3, 10),
    ],
  },
] as const satisfies readonly { id: string; name: string; tagline: string; rules: readonly Rule[] }[];

export type MoneyTypeId = (typeof MONEY_TYPES)[number]['id'];
export const moneyType = (id: MoneyTypeId) => MONEY_TYPES.find((t) => t.id === id)!;

export interface Check {
  text: string;
  /** Angka pengguna, siap ditampilkan */
  value: string;
  /** 0 sampai 1 */
  met: number;
}

export interface RatedType {
  id: MoneyTypeId;
  name: string;
  tagline: string;
  /** Rata-rata ketiga kriteria, 0 sampai 100 */
  score: number;
  checks: Check[];
}

/**
 * Bila skornya sama, kebiasaan yang jarang dimiliki orang lebih menggambarkan
 * seseorang: hampir semua orang bisa "sedikit hiburan", tidak semua orang rutin berbagi.
 */
const RARE_FIRST: MoneyTypeId[] = [
  'giver', 'investor', 'tracker', 'visionary', 'optimizer', 'explorer', 'spontaneous', 'enjoyer',
  'provider', 'planner', 'adaptive', 'strategist', 'minimalist', 'saver', 'balancer', 'essentialist',
];

/** Menilai semua tipe, dari yang paling cocok. */
export function rateTypes(facts: MoneyFacts): RatedType[] {
  return MONEY_TYPES.map(({ id, name, tagline, rules }) => {
    const checks = rules.map(({ text, fact, none, full }) => {
      const value = facts[fact];
      const met = value === null ? 0 : Math.max(0, Math.min(1, (value - none) / (full - none)));
      return { text, value: formatFact(fact, value), met };
    });
    return { id, name, tagline, checks, score: Math.round((checks.reduce((sum, c) => sum + c.met, 0) / rules.length) * 100) };
  }).sort((a, b) => b.score - a.score || RARE_FIRST.indexOf(a.id) - RARE_FIRST.indexOf(b.id));
}

/** AI memilih dari tipe yang kriterianya paling terpenuhi, bukan bebas dari enam belas. */
export const CANDIDATES = 6;
