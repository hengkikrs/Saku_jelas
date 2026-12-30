import { cleanAmount, cleanText } from './clean';
import { formatRupiah } from './finance-utils';
import { CANDIDATES, MONEY_TYPES, rateTypes, type MoneyFacts, type MoneyTypeId } from './money-type';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from './types';

export interface Tip {
  title: string;
  detail: string;
  category: ExpenseCategory | null;
  /** Perkiraan hemat per bulan; 0 bila sarannya bukan soal menghemat */
  saving: number;
}

export interface Advice {
  type: MoneyTypeId;
  /** Tipe kedua yang juga terlihat */
  second: MoneyTypeId | null;
  reason: string;
  tips: Tip[];
  by: 'ai' | 'device';
}

const round = (value: number) => Math.round(value / 1000) * 1000;

/* ---------- Jawaban AI ---------- */

const words = (value: unknown, max: number) => {
  if (typeof value !== 'string') return '';
  const text = value.replace(/[*_`#]+/g, '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  // Potong di akhir kalimat supaya tidak menggantung
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > max * 0.4 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}...`;
};

/** Memeriksa jawaban AI; null bila tipenya tidak dikenal atau isinya kosong. */
export function readAdvice(answer: unknown, facts: MoneyFacts): Advice | null {
  if (typeof answer !== 'object' || answer === null) return null;
  const raw = answer as Record<string, unknown>;
  const allowed = rateTypes(facts).slice(0, CANDIDATES).map((t) => t.id);
  const pick = (value: unknown) => {
    const text = String(value ?? '').toLowerCase().replace(/^the\s+/, '').trim();
    return allowed.find((id) => id === text) ?? null;
  };
  const type = pick(raw.type);
  const reason = words(raw.reason, 480);
  const tips = (Array.isArray(raw.tips) ? raw.tips : [])
    .map((entry): Tip => {
      const tip = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
      const category = EXPENSE_CATEGORIES.find((c) => c === tip.category) ?? null;
      // Tidak ada orang yang bisa memangkas lebih dari separuh satu kategori dalam sebulan
      const spent = category ? (facts.spending.find((s) => s.category === category)?.monthly ?? 0) : (facts.expense ?? 0) * 0.4;
      return {
        title: words(tip.title, 70),
        detail: words(tip.detail, 260),
        category,
        saving: round(Math.min(cleanAmount(tip.saving), spent / 2)),
      };
    })
    .filter((t) => t.title && t.detail)
    .slice(0, 4);
  if (!type || !reason || !tips.length) return null;
  const second = pick(raw.second);
  return { type, second: second === type ? null : second, reason, tips, by: 'ai' };
}

/* ---------- Tanpa AI ---------- */

/** Tipe dari skor tertinggi dan saran dari aturan sederhana, saat AI tidak bisa dipakai. */
export function computeAdvice(facts: MoneyFacts): Advice {
  const [first, next] = rateTypes(facts);
  const tips: Tip[] = [];
  const over = facts.spending.filter((s) => s.limit && s.monthly > s.limit).slice(0, 2);
  for (const { category, monthly, limit } of over) {
    tips.push({
      title: `Turunkan ${category} ke batasnya`,
      detail: `Rata-rata ${formatRupiah(round(monthly))} per bulan, di atas batas ${formatRupiah(limit!)}.`,
      category,
      saving: round(monthly - limit!),
    });
  }
  const fun = facts.spending.find((s) => s.category === 'Makanan & Minuman' || s.category === 'Hiburan');
  if (fun && fun.monthly > 0 && (facts.lifestyle ?? 0) > 35 && !over.includes(fun)) {
    tips.push({
      title: `Kurangi ${fun.category} sedikit saja`,
      detail: `Makanan, minuman, dan hiburan mengambil ${Math.round(facts.lifestyle!)}% pengeluaran. Kurangi satu dari tujuh kali jajan.`,
      category: fun.category,
      saving: round(fun.monthly / 7),
    });
  }
  if (facts.savingsRate !== null && facts.savingsRate < 20) {
    tips.push({
      title: 'Sisihkan uang di awal bulan',
      detail: `Sisa uang baru ${Math.round(facts.savingsRate)}% dari pemasukan. Pindahkan 20% ke kantong tabungan begitu gaji masuk.`,
      category: null,
      saving: 0,
    });
  }
  const open = facts.spending.find((s) => !s.limit && s.monthly > 0);
  if (open) {
    tips.push({
      title: `Pasang batas untuk ${open.category}`,
      detail: `Belum ada batas anggarannya. Mulai dari ${formatRupiah(round(open.monthly * 0.9))} per bulan, 10% di bawah kebiasaan sekarang.`,
      category: open.category,
      saving: round(open.monthly * 0.1),
    });
  }
  if (!facts.goals) {
    tips.push({
      title: 'Buat kantong dana darurat',
      detail: `Targetkan tiga kali pengeluaran sebulan, sekitar ${formatRupiah(round((facts.expense ?? 0) * 3))}.`,
      category: null,
      saving: 0,
    });
  }
  if (!tips.length) {
    const top = facts.spending.find((s) => s.category !== 'Tempat Tinggal' && s.monthly > 0);
    tips.push({
      title: 'Pertahankan kebiasaan ini',
      detail: top
        ? `Anggaran terjaga dan masih ada sisa uang. Pos terbesar selain rumah adalah ${top.category}, ${formatRupiah(round(top.monthly))} per bulan.`
        : 'Anggaran terjaga dan masih ada sisa uang.',
      category: top?.category ?? null,
      saving: 0,
    });
  }
  const best = [...first.checks].sort((a, b) => b.met - a.met).slice(0, 2);
  return {
    type: first.id,
    second: next.score >= 60 ? next.id : null,
    reason: `Kriteria tipe ini paling banyak terpenuhi, skornya ${first.score} dari 100. Yang paling kuat: ${best
      .map((c) => `${c.text[0].toLowerCase()}${c.text.slice(1)} (Anda ${c.value})`)
      .join('; ')}.`,
    tips: tips.slice(0, 4),
    by: 'device',
  };
}

/* ---------- Penilaian terakhir, disimpan di perangkat ---------- */

export interface SavedAdvice extends Advice {
  date: string;
  /** Penanda isi catatan saat dinilai */
  mark: string;
}

const keyOf = (uid: string | null) => `cuanchill_tipe_v1_${uid ?? 'local'}`;

export function loadAdvice(uid: string | null): SavedAdvice | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(keyOf(uid)) ?? 'null') as SavedAdvice | null;
    return saved && MONEY_TYPES.some((t) => t.id === saved.type) && Array.isArray(saved.tips) ? saved : null;
  } catch {
    return null;
  }
}

export function storeAdvice(uid: string | null, advice: SavedAdvice) {
  try {
    window.localStorage.setItem(keyOf(uid), JSON.stringify(advice));
  } catch {
    // penyimpanan penuh atau diblokir: hasilnya tetap tampil sampai halaman ditutup
  }
}

/** Penilaian atas data yang sudah dihapus tidak boleh muncul lagi. */
export function forgetAdvice(uid: string | null) {
  try {
    window.localStorage.removeItem(keyOf(uid));
  } catch {
    // penyimpanan diblokir: memang tidak ada yang tersimpan
  }
}
