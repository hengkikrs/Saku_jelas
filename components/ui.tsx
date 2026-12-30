'use client';

import React from 'react';
import { formatRupiah } from '@/lib/finance-utils';
import { ACCOUNT_KINDS } from '@/lib/accounts';
import type { AccountKind, Category, TransactionItem, TransactionType } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Ikon, type IkonName } from './Ikon';
import { useStore } from './StoreProvider';

/* ---------- Kelas bersama ---------- */

const btnBase =
  'inline-flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-2 font-display text-[15px] font-medium transition-[background-color,transform,box-shadow] whitespace-nowrap disabled:opacity-60';
// Tombol berbayang ikut "tertekan" saat diklik
const btnRaised = 'shadow-btn active:translate-x-0.5 active:translate-y-[3px] active:shadow-none';

export const btnPrimary = `${btnBase} ${btnRaised} border-cta-edge bg-cta text-on-tint hover:bg-cta-strong`;
export const btnSecondary = `${btnBase} ${btnRaised} border-edge bg-surface text-ink hover:bg-sunken`;
export const btnQuiet = `${btnBase} border-transparent text-ink-2 hover:bg-sunken-strong hover:text-ink`;
export const btnDanger = `${btnBase} ${btnRaised} border-terra-edge bg-terra text-on-tint hover:brightness-105`;
export const linkButton =
  'inline-flex items-center gap-1 text-sm font-bold text-brand-ink underline-offset-4 hover:underline whitespace-nowrap disabled:opacity-50';

// text-base di layar kecil mencegah iOS memperbesar halaman saat kolom disentuh
export const fieldClass =
  'w-full rounded-xl border-2 border-line-strong bg-surface px-3.5 py-2 text-base sm:text-sm text-ink placeholder:text-ink-3 focus:outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-ink/30 disabled:opacity-60';
export const labelClass = 'mb-1.5 block text-sm font-bold text-ink-2';

/* ---------- Kategori ---------- */

export function CategoryIcon({ category, className }: { category: Category; className?: string }) {
  const { color, icon } = useStore().categories.style(category);
  return <TintIcon color={color} icon={icon} className={className} />;
}

/** Isi pilihan kategori di form dan saringan. */
export function CategoryOptions({ of }: { of: 'all' | TransactionType }) {
  const { categories } = useStore();
  return categories[of].map((c) => (
    <option key={c} value={c}>
      {categories.name(c)}
    </option>
  ));
}

export function AccountIcon({ kind, className }: { kind: AccountKind; className?: string }) {
  return <TintIcon color={ACCOUNT_KINDS[kind].color} icon={ACCOUNT_ICON[kind]} className={className} />;
}

const ACCOUNT_ICON: Record<AccountKind, IkonName> = { bank: 'bank', ewallet: 'ponsel', cash: 'dompet', other: 'celeng' };

export function TintIcon({ color, icon, className }: { color: string; icon: IkonName; className?: string }) {
  return (
    <span
      className={cn(
        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 p-1',
        className
      )}
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 38%, var(--surface))`,
        borderColor: `color-mix(in srgb, ${color} 72%, var(--ink))`,
      }}
    >
      <Ikon name={icon} className="h-full w-full" />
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

export function heatClass(intensity: number, type: TransactionType = 'expense'): string {
  return levelClass(heatLevel(intensity), type);
}

/** Merah untuk uang keluar, hijau untuk uang masuk; tingkat 0 berarti kosong. */
export function levelClass(level: number, type: TransactionType): string {
  return type === 'income' && level > 0 ? `heat-in-${level}` : `heat-${level}`;
}

/** Keterangan warna; tanda + dan - membuatnya terbaca tanpa membedakan warna. */
export function HeatLegend({ types = ['expense'] }: { types?: readonly TransactionType[] }) {
  return (
    <span className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-ink-3">
      {types.map((type) => (
        <span key={type} className="inline-flex items-center gap-2">
          {type === 'income' ? '+ Masuk' : '- Keluar'}
          <span className="inline-flex gap-0.5" aria-hidden="true">
            {[1, 2, 3, 4].map((n) => (
              <span key={n} className={`h-3 w-5 first:rounded-l last:rounded-r ${levelClass(n, type)}`} />
            ))}
          </span>
          <span className="sr-only">makin pekat makin besar</span>
        </span>
      ))}
    </span>
  );
}

/* ---------- Komponen ---------- */

export function Card({ className, ...props }: React.ComponentProps<'section'>) {
  return (
    <section
      className={cn('rounded-2xl border-2 border-edge bg-surface p-5 shadow-card sm:p-6', className)}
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
        <h2 className="text-xl font-semibold text-ink">{title}</h2>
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
  grid = false,
  className,
}: {
  options: readonly { id: T; label: string; icon?: IkonName; count?: number; dot?: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  /** Di ponsel: dua kolom, ikonnya tetap tampil */
  grid?: boolean;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'flex w-fit max-w-full flex-wrap gap-1.5 sm:gap-2',
        grid && 'max-sm:grid max-sm:w-full max-sm:grid-cols-2 max-sm:[&>:last-child:nth-child(odd)]:col-span-2',
        className
      )}
    >
      {options.map(({ id, label: text, icon, count, dot }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-full border-2 px-2.5 py-1.5 font-display text-sm sm:px-3.5 sm:text-[15px] whitespace-nowrap transition-colors',
            value === id
              ? 'border-brand-strong bg-brand text-white'
              : 'border-line-strong bg-surface text-ink hover:bg-sunken'
          )}
        >
          {icon && <Ikon name={icon} className={cn('-my-1', !grid && 'hidden sm:block')} />}
          {dot && (
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: dot }}
            />
          )}
          {text}
          {count !== undefined && ` (${count})`}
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
  safe: 'text-in',
  warning: 'text-warn',
  exceeded: 'text-out',
};

const TONE_FILL: Record<BudgetTone, string> = {
  safe: 'bg-good-fill',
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
      className="h-3 overflow-hidden rounded-full border border-line-strong bg-sunken-strong"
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
      className={cn('font-extrabold tabular-nums whitespace-nowrap', income ? 'text-in' : 'text-out', className)}
    >
      {income ? '+ ' : '- '}
      {formatRupiah(tx.amount)}
    </span>
  );
}

/** Angka satu baris yang mengecil sendiri supaya tidak pernah keluar dari kartunya. */
export function FitText({
  children,
  max,
  className,
}: {
  children: string;
  /** Ukuran huruf terbesar dalam piksel */
  max: number;
  className?: string;
}) {
  return (
    <span className={cn('@container block min-w-0', className)}>
      <span
        className="block whitespace-nowrap"
        style={{ fontSize: `min(${max}px, ${(100 / (children.length * 0.6)).toFixed(2)}cqw)` }}
      >
        {children}
      </span>
    </span>
  );
}

/** Label angka berlatar warna lembut. */
export function Pill({
  tone,
  className,
  ...props
}: React.ComponentProps<'span'> & { tone: 'in' | 'out' | 'warn' | 'plain' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-3 py-1 font-bold tabular-nums whitespace-nowrap',
        tone === 'in' && 'bg-in-soft text-in',
        tone === 'out' && 'bg-out-soft text-out',
        tone === 'warn' && 'bg-warn-soft text-warn',
        tone === 'plain' && 'bg-sunken text-ink-2',
        className
      )}
      {...props}
    />
  );
}
