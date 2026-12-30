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

export type Category = (typeof ALL_CATEGORIES)[number];
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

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
  category: ExpenseCategory;
  limitAmount: number;
  month: string; // YYYY-MM
}

export interface GoalItem {
  id: string;
  ownerId: string;
  name: string;
  targetAmount: number;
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

/** Pindah uang antar akun sendiri; bukan pemasukan dan bukan pengeluaran. */
export interface TransferItem {
  id: string;
  from: string;
  to: string;
  amount: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  notes: string;
}

export interface WealthData {
  /** Selalu berisi minimal satu akun; yang pertama adalah akun utama (`MAIN_ACCOUNT`) */
  accounts: AccountItem[];
  transfers: TransferItem[];
  items: WealthItem[];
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

export type PeriodFilter = '1d' | '7d' | '1m' | '3m' | 'all';

export const BLUEPRINT_LIMITS = {
  titleMax: 120,
  merchantMax: 100,
  locationMax: 160,
  notesMax: 500,
  itemsSummaryMax: 600,
  goalNameMax: 80,
  accountNameMax: 40,
  accountNumberMax: 30,
  usernameMax: 80,
  amountMax: 100000000000,
} as const;
