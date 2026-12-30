import { cleanText, isOwnCategory as isOwn } from './clean';
import {
  ALL_CATEGORIES,
  BLUEPRINT_LIMITS,
  CATEGORY_IKONS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type BudgetItem,
  type Category,
  type CategoryIkon,
  type CategoryItem,
  type TransactionItem,
} from './types';

/* ---------- Kategori pengeluaran milik pengguna ----------
 * Aturan Firestore hanya menerima nama kategori bawaan, jadi catatan menyimpan id yang tidak pernah berubah
 * dan nama yang tampil dicari di sini. Mengubah nama atau menghapus kategori tidak menulis ulang catatan.
 */

/** Tempat pindah catatan yang kategorinya dihapus; dipakai juga oleh pemasukan, jadi tidak bisa diubah. */
export const FALLBACK = 'Lainnya' satisfies Category;

export interface CategoryStyle {
  color: string;
  icon: CategoryIkon;
}

/* Satu gambar dan satu warna tetap per kategori di semua halaman */
const STYLES: Record<string, CategoryStyle> = {
  'Makanan & Minuman': { color: '#90b799', icon: 'makan' },
  'Belanja Harian': { color: '#d58064', icon: 'belanja' },
  Transportasi: { color: '#ecb955', icon: 'transport' },
  'Tagihan & Utilitas': { color: '#7fb0bd', icon: 'tagihan' },
  Kesehatan: { color: '#e79aa0', icon: 'sehat' },
  Hiburan: { color: '#a88bb5', icon: 'hiburan' },
  Pendidikan: { color: '#b48a5e', icon: 'didik' },
  'Tempat Tinggal': { color: '#4a7290', icon: 'rumah' },
  'Gaji & Usaha': { color: '#90b799', icon: 'gaji' },
  'Investasi & Bonus': { color: '#ecb955', icon: 'investasi' },
  [FALLBACK]: { color: '#b9aa95', icon: 'lain' },
};

/** Dipilih supaya tidak mirip warna bawaan di atas. */
const COLORS = [
  '#5f9e8f', '#c2607a', '#8c9a3f', '#6c79c4', '#e08a3c', '#7a5a86', '#3f8fa8', '#a9553d',
  '#b7c26a', '#d79bc4', '#5b7a4a', '#8fb4e3', '#c79a2e', '#8a6f63', '#66b3a6', '#d9665a',
];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export interface CategoryBook {
  /** Kategori pengeluaran yang masih dipakai, Lainnya selalu terakhir */
  expense: Category[];
  income: readonly Category[];
  all: Category[];
  /** Kategori bawaan yang sudah dihapus dan namanya belum dipakai lagi */
  removed: CategoryItem[];
  /** Kategori yang dipakai sekarang untuk sebuah id: yang sudah dihapus mengarah ke tempat pindahnya */
  resolve: (id: Category) => Category;
  name: (id: Category) => string;
  style: (id: Category) => CategoryStyle;
}

export function categoryBook(items: CategoryItem[] = []): CategoryBook {
  const saved = new Map(items.map((c) => [c.id, c]));
  const active = (id: Category) => !saved.get(id)?.into;
  const expense: Category[] = [
    ...EXPENSE_CATEGORIES.filter((id) => id !== FALLBACK && active(id)),
    ...items.filter((c) => isOwn(c.id) && !c.into).map((c) => c.id),
    FALLBACK,
  ];
  const income = INCOME_CATEGORIES;
  const all = [...expense.slice(0, -1), ...income];
  const known = new Set(all);
  const nameOf = (id: Category) => saved.get(id)?.name ?? id;
  const resolve = (id: Category) => {
    const now = saved.get(id)?.into ?? id;
    return known.has(now) ? now : FALLBACK;
  };
  return {
    expense,
    income,
    all,
    removed: items.filter((c) => c.into && !isOwn(c.id) && !all.some((id) => same(nameOf(id), c.name))),
    resolve,
    name: (id) => nameOf(resolve(id)),
    style: (id) => saved.get(resolve(id)) ?? STYLES[resolve(id)],
  };
}

/** Catatan yang kategorinya sudah dihapus tampil di tempat pindahnya. */
export const withCurrentCategory = <T extends { category: Category }>(items: T[], book: CategoryBook): T[] =>
  items.some((t) => book.resolve(t.category) !== t.category)
    ? items.map((t) => (book.resolve(t.category) === t.category ? t : { ...t, category: book.resolve(t.category) }))
    : items;

/** Batas anggaran tidak ikut pindah: kategorinya hilang, batasnya juga. */
export const activeBudgets = (budgets: BudgetItem[], book: CategoryBook): BudgetItem[] =>
  budgets.every((b) => book.expense.includes(b.category)) ? budgets : budgets.filter((b) => book.expense.includes(b.category));

/** Saran dari AI menyebut nama bawaan, karena nama buatan pengguna tidak pernah dikirim. */
export const withCurrentNames = (text: string, book: CategoryBook): string =>
  EXPENSE_CATEGORIES.reduce<string>((t, id) => (book.name(id) === id ? t : t.replaceAll(id, () => book.name(id))), text);

/* ---------- Menyimpan perubahan ---------- */

export interface CategoryInput {
  name: string;
  icon: CategoryIkon;
}

/** Alasan sebuah nama ditolak, atau null bila bisa dipakai. */
export function categoryNameError(items: CategoryItem[] | undefined, name: string, id: Category): string | null {
  const book = categoryBook(items);
  const wanted = cleanText(name, BLUEPRINT_LIMITS.categoryNameMax);
  if (!wanted) return 'Mohon isi nama kategorinya.';
  const taken = book.all.find((c) => c !== id && same(book.name(c), wanted));
  if (taken) return `Kategori ${book.name(taken)} sudah ada. Pakai nama lain.`;
  if (!book.expense.includes(id) && book.expense.length >= BLUEPRINT_LIMITS.categoryMax) {
    return `Paling banyak ${BLUEPRINT_LIMITS.categoryMax} kategori. Hapus yang tidak dipakai dulu.`;
  }
  return null;
}

export function newCategoryId(items: CategoryItem[] = []): Category {
  for (;;) {
    const id = `k${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}` as const;
    if (!items.some((c) => c.id === id)) return id;
  }
}

/** Warna untuk kategori baru: yang paling jarang dipakai kategori lain. */
export function nextColor(items: CategoryItem[] = []): string {
  const uses = (color: string) => items.filter((c) => !c.into && c.color === color).length;
  return [...COLORS].sort((a, b) => uses(a) - uses(b))[0];
}

/** Menambah kategori baru, atau mengubah nama dan ikon yang sudah ada. */
export function saveCategory(items: CategoryItem[] = [], id: Category, input: CategoryInput): CategoryItem[] {
  const name = cleanText(input.name, BLUEPRINT_LIMITS.categoryNameMax);
  const old = items.find((c) => c.id === id);
  if (old) return items.map((c) => (c === old ? { ...c, name, icon: input.icon } : c));
  return [...items, { id, name, icon: input.icon, color: STYLES[id]?.color ?? nextColor(items) }];
}

/** Menghapus kategori; semua catatannya, termasuk yang dulu pindah ke sini, tampil di `into`. */
export function removeCategory(items: CategoryItem[] = [], id: Category, into: Category): CategoryItem[] {
  const book = categoryBook(items);
  if (id === FALLBACK || id === into || !book.expense.includes(id) || !book.expense.includes(into)) return items;
  const gone: CategoryItem = items.find((c) => c.id === id) ?? { id, name: id, ...STYLES[id] };
  return [...items.filter((c) => c.id !== id), { ...gone, into }].map((c) => (c.into === id ? { ...c, into } : c));
}

/** Mengembalikan kategori bawaan yang dihapus beserta catatannya. */
export const restoreCategory = (items: CategoryItem[] = [], id: Category): CategoryItem[] =>
  items.map((c) => (c.id === id ? { ...c, into: undefined } : c));

/** Membuang isi yang tidak sah, dari berkas cadangan maupun cloud. */
export function readCategories(raw: unknown): CategoryItem[] {
  const items: CategoryItem[] = [];
  for (const c of (Array.isArray(raw) ? raw : []) as Partial<Record<keyof CategoryItem, unknown>>[]) {
    const id = String(c?.id ?? '') as Category;
    const builtin = id !== FALLBACK && (EXPENSE_CATEGORIES as readonly string[]).includes(id);
    if ((!builtin && !isOwn(id)) || items.some((x) => x.id === id)) continue;
    items.push({
      id,
      name: cleanText(c.name, BLUEPRINT_LIMITS.categoryNameMax) || (builtin ? id : 'Kategori'),
      icon: CATEGORY_IKONS.find((i) => i === c.icon) ?? STYLES[id]?.icon ?? 'lain',
      color: typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : (STYLES[id]?.color ?? COLORS[0]),
      ...(typeof c.into === 'string' && c.into ? { into: c.into as Category } : {}),
    });
  }
  const { expense } = categoryBook(items);
  return items.map((c) => (c.into && !expense.includes(c.into) ? { ...c, into: FALLBACK } : c));
}

/**
 * Kategori milik `extra` yang ikut dibawa saat dua data digabung, dan padanan tiap id-nya. Nama yang sudah
 * dipakai di `current` dianggap kategori yang sama; kategori di `current` tidak berubah.
 */
export function mergeCategories(
  current: { categories?: CategoryItem[]; transactions: TransactionItem[]; budgets: BudgetItem[] },
  extra: CategoryItem[] = []
): { categories: CategoryItem[]; translate: (id: Category) => Category } {
  const theirs = categoryBook(extra);
  const inUse = new Set([...current.transactions, ...current.budgets].map((x) => x.category));
  let merged = current.categories ?? [];
  const moved = new Map<Category, Category>();
  for (const item of extra) {
    if (merged.some((c) => c.id === item.id)) continue;
    const mine = categoryBook(merged);
    const twin = mine.expense.find((id) => id !== item.id && same(mine.name(id), item.name));
    if (item.into) {
      if (!isOwn(item.id) && !inUse.has(item.id)) merged = [...merged, item];
    } else if (isOwn(item.id)) {
      if (twin) moved.set(item.id, twin);
      else merged = [...merged, item];
    } else if (!twin) {
      merged = [...merged, item];
    }
  }
  return {
    categories: readCategories(merged),
    translate: (id) => moved.get(theirs.resolve(id)) ?? theirs.resolve(id),
  };
}

/* ---------- Bentuk yang diterima Firestore ---------- */

/** Kategori untuk kolom `category`; id buatan pengguna dititipkan di `location` atau di id dokumen. */
export const cloudCategory = (id: Category) => (isOwn(id) ? { category: FALLBACK, own: id } : { category: id, own: undefined });

export const isCategoryId = (value: unknown): value is Category =>
  typeof value === 'string' && ((ALL_CATEGORIES as readonly string[]).includes(value) || isOwn(value));

/** Satu kategori hanya punya satu batas per bulan, jadi id-nya bisa memuat keduanya. */
export const ownBudgetId = (category: Category, month: string) => (isOwn(category) ? `kat-${category}-${month}` : null);

export const budgetCategory = (docId: string, category: unknown): Category => {
  const own = /^kat-(k[a-z0-9]{4,11})-\d{4}-\d{2}$/.exec(docId)?.[1];
  return (own as Category | undefined) ?? (isCategoryId(category) ? category : FALLBACK);
};
