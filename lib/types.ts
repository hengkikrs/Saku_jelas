export type TransactionType = 'expense' | 'income';

export const EXPENSE_CATEGORIES = [
  'Makanan & Minuman',
  'Belanja Harian',
  'Transportasi',
  'Tagihan & Utilitas',
  'Kesehatan',
  'Hiburan',
  'Pendidikan',
  'Tempat Tinggal',
  'Lainnya',
] as const;

export const INCOME_CATEGORIES = [
  'Gaji & Usaha',
  'Investasi & Bonus',
  'Lainnya',
] as const;

export const ALL_CATEGORIES = [
  'Makanan & Minuman',
  'Belanja Harian',
  'Transportasi',
  'Tagihan & Utilitas',
  'Kesehatan',
  'Hiburan',
  'Pendidikan',
  'Tempat Tinggal',
  'Gaji & Usaha',
  'Investasi & Bonus',
  'Lainnya',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
/** Id kategori buatan pengguna; nama dan ikonnya ada di `WealthData.categories` */
export type OwnCategory = `k${string}`;
/** Nama kategori bawaan sekaligus id-nya: nama yang tampil bisa diubah pengguna, lihat `lib/categories.ts` */
export type Category = (typeof ALL_CATEGORIES)[number] | OwnCategory;

/** Ikon yang bisa dipilih untuk kategori, dari yang bawaan ke yang paling sering dibutuhkan. */
export const CATEGORY_IKONS = [
  'makan', 'belanja', 'transport', 'tagihan', 'sehat', 'hiburan', 'didik', 'rumah',
  'kafe', 'mie', 'donat', 'baju', 'tas', 'gunting', 'dumbel', 'hati', 'kado', 'botol', 'paw', 'taman',
  'mobil', 'bensin', 'kereta', 'pesawat', 'hotel', 'ombak', 'bioskop', 'kamera', 'ponsel', 'wifi', 'servis',
  'kampus', 'bank', 'kartu', 'celeng', 'permata', 'investasi', 'gaji', 'kalender', 'lain',
] as const;
export type CategoryIkon = (typeof CATEGORY_IKONS)[number];

export const PAYMENT_METHODS = [
  'QRIS',
  'Tunai',
  'Transfer Bank',
  'Kartu Debit',
  'Kartu Kredit',
  'E-Wallet',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const DISTRICTS = [
  'Jakarta Selatan',
  'Jakarta Pusat',
  'Jakarta Barat',
  'Jakarta Timur',
  'Jakarta Utara',
  'Tangerang & BSD',
  'Bekasi & Depok',
  'Bandung',
  'Surabaya',
  'Online & Digital',
  'Lainnya',
] as const;

export type District = (typeof DISTRICTS)[number];

/** Transaksi tanpa tempat fisik; selalu tersedia sebagai pilihan wilayah */
export const ONLINE_REGION = 'Online & Digital' satisfies District;

export type ReceiptSource = 'manual' | 'ocr' | 'import';

export type GoalColor = 'teal' | 'sky' | 'amber' | 'rose' | 'slate';

export interface TransactionItem {
  id: string;
  ownerId: string;
  title: string;
  merchant: string;
  type: TransactionType;
  amount: number;
  category: Category;
  paymentMethod: PaymentMethod;
  location: string;
  district: District;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  notes: string;
  receiptSource: ReceiptSource;
  itemsSummary: string;
  /** Kota atau daerah dari lokasi yang diisi; `district` tetap ada karena dipakai aturan Firestore */
  region?: string;
  /** Titik GPS saat dicatat, bila diizinkan */
  lat?: number;
  lng?: number;
  /** Akun yang dipakai; kosong berarti akun utama */
  accountId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface BudgetItem {
  id: string;
  ownerId: string;
  category: Category;
  limitAmount: number;
  month: string; // YYYY-MM
}

export interface GoalItem {
  id: string;
  ownerId: string;
  name: string;
  targetAmount: number;
  /**
   * Isi yang tidak diambil dari akun mana pun, dari sebelum setoran memotong saldo akun.
   * Setorannya sendiri ada di `WealthData.transfers`; jumlah keduanya dari `goalTotal`.
   */
  currentAmount: number;
  deadline: string; // YYYY-MM-DD or ''
  color: GoalColor;
}

/** Aset atau utang; tiap perubahan nilai dicatat bersama tanggalnya. */
export interface WealthItem {
  id: string;
  name: string;
  kind: 'asset' | 'debt';
  values: { date: string; value: number }[];
}

export type AccountKind = 'bank' | 'ewallet' | 'cash' | 'other';

/** Tempat uang disimpan. Saldo kini = `opening` + transaksi + transfer di akun itu. */
export interface AccountItem {
  id: string;
  name: string;
  kind: AccountKind;
  /** Nama pemilik rekening */
  holder: string;
  /** Nomor rekening atau nomor ponsel e-wallet */
  number: string;
  opening: number;
}

/**
 * Pindah uang antar akun sendiri; bukan pemasukan dan bukan pengeluaran. `from` dan `to` berisi id akun,
 * atau `pocketRef` kantong tabungan saat kantongnya diisi atau diambil.
 */
export interface TransferItem {
  id: string;
  from: string;
  to: string;
  amount: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  notes: string;
  /** Uangnya sudah lebih dulu ada di kantong; transfer ini hanya mencatat akun asalnya */
  settles?: true;
}

/** Kategori buatan pengguna, atau kategori bawaan yang nama atau ikonnya diubah. */
export interface CategoryItem {
  id: Category;
  name: string;
  icon: CategoryIkon;
  color: string;
  /** Terisi bila sudah dihapus: catatannya tampil di kategori ini */
  into?: Category;
}

export interface WealthData {
  /** Selalu berisi minimal satu akun; yang pertama adalah akun utama (`MAIN_ACCOUNT`) */
  accounts: AccountItem[];
  transfers: TransferItem[];
  items: WealthItem[];
  /** Hanya yang berbeda dari bawaan; kosong selama pengguna belum mengubah kategori */
  categories?: CategoryItem[];
}

export interface OcrLineItem {
  name: string;
  qty: number;
  /** Harga seluruh jumlahnya, bukan harga satuan */
  price: number;
}

export interface OcrReceiptResult {
  merchant: string;
  title: string;
  location: string;
  address: string;
  district: District;
  date: string;
  time: string;
  /** Pajak dan layanan yang ditambahkan di atas harga barang */
  tax: number;
  discount: number;
  total: number;
  paymentMethod: PaymentMethod;
  category: ExpenseCategory;
  items: OcrLineItem[];
  rawText: string;
  confidence: 'tinggi' | 'sedang' | 'rendah';
  /** Isian yang tidak terbaca dan perlu dilengkapi pengguna */
  missing: ('total' | 'merchant' | 'date')[];
}

export type AppTab =
  | 'overview'
  | 'transactions'
  | 'heatmap'
  | 'ocr'
  | 'budgets'
  | 'reports'
  | 'accounts'
  | 'profile';

/** Kedua tanggalnya ikut dihitung */
export interface DateRange {
  from: string;
  to: string;
}

export type PeriodFilter = '1d' | '7d' | '1m' | '3m' | 'all' | DateRange;

export const BLUEPRINT_LIMITS = {
  titleMax: 120,
  merchantMax: 100,
  locationMax: 160,
  notesMax: 500,
  itemsSummaryMax: 600,
  goalNameMax: 80,
  accountNameMax: 40,
  accountNumberMax: 30,
  categoryNameMax: 24,
  categoryMax: 40,
  usernameMax: 80,
  amountMax: 100000000000,
} as const;
