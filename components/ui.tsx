'use client';

import React from 'react';
import {
  BookOpen,
  Car,
  Coins,
  Ellipsis,
  HeartPulse,
  House,
  Pencil,
  ReceiptText,
  ShoppingBasket,
  Ticket,
  Trash2,
  TrendingUp,
  Utensils,
  type LucideIcon,
} from 'lucide-react';
import { formatDateId, formatRupiah } from '@/lib/finance-utils';
import type { Category, TransactionItem } from '@/lib/types';
import { cn } from '@/lib/utils';

/* ---------- Kelas bersama ---------- */

const btnBase =
  'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-60';

export const btnPrimary = `${btnBase} bg-brand text-white hover:bg-brand-strong`;
export const btnSecondary = `${btnBase} border border-line-strong bg-surface text-ink hover:bg-sunken`;
export const btnQuiet = `${btnBase} text-ink-2 hover:bg-sunken-strong hover:text-ink`;
export const linkButton =
  'inline-flex items-center gap-1 text-sm font-semibold text-brand-ink underline-offset-4 hover:underline whitespace-nowrap disabled:opacity-50';

// text-base di layar kecil mencegah iOS memperbesar halaman saat kolom disentuh
export const fieldClass =
  'w-full rounded-lg border border-line-strong bg-surface px-3.5 py-2.5 text-base sm:text-sm text-ink placeholder:text-ink-3 focus:outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/30 disabled:opacity-60';
export const labelClass = 'mb-1.5 block text-sm font-medium text-ink-2';

/* ---------- Warna kategori: diambil dari pecahan rupiah ---------- */

const CATEGORY_STYLE: Record<Category, { color: string; icon: LucideIcon }> = {
  'Makanan & Minuman': { color: '#99662A', icon: Utensils },
  'Belanja Harian': { color: '#357A54', icon: ShoppingBasket },
  Transportasi: { color: '#3A6FB0', icon: Car },
  'Tagihan & Utilitas': { color: '#7257A5', icon: ReceiptText },
  Kesehatan: { color: '#B8434B', icon: HeartPulse },
  Hiburan: { color: '#A3487D', icon: Ticket },
  Pendidikan: { color: '#2A7780', icon: BookOpen },
  'Tempat Tinggal': { color: '#56677F', icon: House },
  'Gaji & Usaha': { color: '#3A6FB0', icon: Coins },
  'Investasi & Bonus': { color: '#357A54', icon: TrendingUp },
  Lainnya: { color: '#6B7280', icon: Ellipsis },
};

export function categoryColor(category: Category): string {
  return (CATEGORY_STYLE[category] ?? CATEGORY_STYLE.Lainnya).color;
}

export function CategoryIcon({ category, className }: { category: Category; className?: string }) {
  const { color, icon: Icon } = CATEGORY_STYLE[category] ?? CATEGORY_STYLE.Lainnya;
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white',
        className
      )}
      style={{ backgroundColor: color }}
    >
      <Icon className="h-[45%] w-[45%]" />
    </span>
  );
}

/* ---------- Skala panas ---------- */

export function heatLevel(intensity: number): 0 | 1 | 2 | 3 | 4 {
  if (intensity <= 0) return 0;
  if (intensity < 0.25) return 1;
  if (intensity < 0.5) return 2;
  if (intensity < 0.75) return 3;
  return 4;
}

export function heatClass(intensity: number): string {
  return `heat-${heatLevel(intensity)}`;
}

export function HeatLegend({ from = 'Rendah', to = 'Tinggi' }: { from?: string; to?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-ink-3">
      {from}
      <span className="inline-flex gap-0.5" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((n) => (
          <span key={n} className={`h-3 w-5 first:rounded-l last:rounded-r heat-${n}`} />
        ))}
      </span>
      {to}
    </span>
  );
}

/* ---------- Komponen ---------- */

export function PocketMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('h-8 w-8', className)} aria-hidden="true">
      <rect x="9" y="2" width="14" height="14" rx="2" fill="#357A54" />
      <path d="M3 9.5h26V21a8 8 0 0 1-8 8H11a8 8 0 0 1-8-8Z" fill="var(--pocket)" />
      <path
        d="M6.2 13h19.6v7.6a5.4 5.4 0 0 1-5.4 5.4h-8.8a5.4 5.4 0 0 1-5.4-5.4Z"
        fill="none"
        stroke="var(--stitch)"
        strokeWidth="1.5"
        strokeDasharray="2.6 1.9"
      />
    </svg>
  );
}

export function Card({ className, ...props }: React.ComponentProps<'section'>) {
  return (
    <section
      className={cn('rounded-2xl border border-line bg-surface p-5 sm:p-6', className)}
      {...props}
    />
  );
}

export function SectionHeading({
  title,
  description,
  action,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn(
        'flex flex-wrap justify-between gap-x-4 gap-y-3',
        description ? 'items-start' : 'items-center',
        className
      )}>
      <div className="min-w-0">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-ink-3">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: readonly { id: T; label: string; icon?: LucideIcon }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl bg-sunken-strong p-1', className)}
    >
      {options.map(({ id, label: text, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 sm:px-3 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-offset-[-2px]',
            value === id ? 'bg-thumb text-ink shadow-sm' : 'text-ink-2 hover:text-ink'
          )}
        >
          {Icon && <Icon className="hidden h-4 w-4 sm:block" aria-hidden="true" />}
          {text}
        </button>
      ))}
    </div>
  );
}

export function IconButton({
  tone = 'neutral',
  className,
  ...props
}: React.ComponentProps<'button'> & { tone?: 'neutral' | 'danger'; 'aria-label': string }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-3 transition-colors',
        tone === 'danger' ? 'hover:bg-out-soft hover:text-out' : 'hover:bg-sunken-strong hover:text-ink',
        className
      )}
      {...props}
    />
  );
}

export type BudgetTone = 'safe' | 'warning' | 'exceeded';

export const TONE_TEXT: Record<BudgetTone, string> = {
  safe: 'text-ink-2',
  warning: 'text-warn',
  exceeded: 'text-out',
};

const TONE_FILL: Record<BudgetTone, string> = {
  safe: 'bg-brand',
  warning: 'bg-warn-fill',
  exceeded: 'bg-out-fill',
};

export function ProgressBar({
  value,
  label,
  tone = 'safe',
  color,
}: {
  value: number;
  label: string;
  tone?: BudgetTone;
  color?: string;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2.5 overflow-hidden rounded-full bg-sunken-strong"
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-300', !color && TONE_FILL[tone])}
        style={{ width: `${pct}%`, backgroundColor: color }}
      />
    </div>
  );
}

export function SignedAmount({ tx, className }: { tx: TransactionItem; className?: string }) {
  const income = tx.type === 'income';
  return (
    <span
      className={cn('font-bold tabular-nums whitespace-nowrap', income ? 'text-in' : 'text-ink', className)}
    >
      {income ? '+' : '-'}
      {formatRupiah(tx.amount)}
    </span>
  );
}

/** Satu baris transaksi, dipakai di Ringkasan, Peta, dan Transaksi versi ponsel. */
export function TransactionRow({
  tx,
  onOpen,
  onEdit,
  onDelete,
  showDate = true,
}: {
  tx: TransactionItem;
  onOpen?: (tx: TransactionItem) => void;
  onEdit?: (tx: TransactionItem) => void;
  onDelete?: (id: string) => void;
  showDate?: boolean;
}) {
  const body = (
    <>
      <CategoryIcon category={tx.category} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-ink">{tx.merchant}</span>
        <span className="mt-0.5 block truncate text-xs text-ink-3">
          {showDate ? formatDateId(tx.date) : tx.time}, {tx.district}
          {tx.receiptSource === 'ocr' && ', dari struk'}
        </span>
      </span>
    </>
  );
  const bodyClass = 'flex min-w-0 flex-1 items-center gap-3 text-left';

  return (
    <li className="flex items-center gap-2 px-4 py-3 transition-colors hover:bg-sunken sm:px-6">
      {onOpen ? (
        <button
          type="button"
          onClick={() => onOpen(tx)}
          aria-label={`Lihat rincian ${tx.merchant}`}
          className={bodyClass}
        >
          {body}
          <SignedAmount tx={tx} className="text-sm" />
        </button>
      ) : (
        <div className={bodyClass}>
          {body}
          <SignedAmount tx={tx} className="text-sm" />
        </div>
      )}
      {(onEdit || onDelete) && (
        <span className="-mr-2 flex shrink-0">
          {onEdit && (
            <IconButton aria-label={`Ubah transaksi ${tx.merchant}`} onClick={() => onEdit(tx)}>
              <Pencil className="h-4 w-4" />
            </IconButton>
          )}
          {onDelete && (
            <IconButton
              tone="danger"
              aria-label={`Hapus transaksi ${tx.merchant}`}
              onClick={() => onDelete(tx.id)}
              className="hidden sm:inline-flex"
            >
              <Trash2 className="h-4 w-4" />
            </IconButton>
          )}
        </span>
      )}
    </li>
  );
}
