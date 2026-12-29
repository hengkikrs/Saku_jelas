'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import {
  Download,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildTransactionsCsv,
  formatDateId,
  formatRupiah,
} from '@/lib/finance-utils';
import {
  ALL_CATEGORIES,
  DISTRICTS,
  type TransactionItem,
} from '@/lib/types';
import {
  Card,
  CategoryIcon,
  IconButton,
  Pill,
  Segmented,
  SignedAmount,
  TransactionRow,
  btnPrimary,
  btnQuiet,
  btnSecondary,
  fieldClass,
  linkButton,
} from './ui';

interface TransactionsViewProps {
  transactions: TransactionItem[];
  onAddNew: () => void;
  onEdit: (tx: TransactionItem) => void;
  onDelete: (id: string) => void;
}

export function TransactionsView({
  transactions,
  onAddNew,
  onEdit,
  onDelete,
}: TransactionsViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [detailTx, setDetailTx] = useState<TransactionItem | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (districtFilter !== 'all' && t.district !== districtFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.merchant} ${t.location} ${t.district} ${t.category} ${t.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, search, typeFilter, categoryFilter, districtFilter]);

  const filteredTotal = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const t of filtered) {
      if (t.type === 'income') inc += t.amount;
      else exp += t.amount;
    }
    return { inc, exp };
  }, [filtered]);

  const typeCounts = useMemo(() => {
    const income = transactions.filter((t) => t.type === 'income').length;
    return { all: transactions.length, income, expense: transactions.length - income };
  }, [transactions]);

  // Dikelompokkan per tanggal; urutannya mengikuti `filtered`
  const groupedByDate = useMemo(() => {
    const groups = new Map<
      string,
      { date: string; items: TransactionItem[]; inc: number; exp: number }
    >();
    for (const t of filtered) {
      const group = groups.get(t.date) ?? { date: t.date, items: [], inc: 0, exp: 0 };
      group.items.push(t);
      if (t.type === 'income') group.inc += t.amount;
      else group.exp += t.amount;
      groups.set(t.date, group);
    }
    return Array.from(groups.values());
  }, [filtered]);

  useEffect(() => {
    if (!detailTx) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailTx(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailTx]);

  const hasFilter =
    Boolean(search) || typeFilter !== 'all' || categoryFilter !== 'all' || districtFilter !== 'all';

  const handleExportCsv = () => {
    const csv = buildTransactionsCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cuanchill-transaksi-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setCategoryFilter('all');
    setDistrictFilter('all');
  };

  const details: [string, string][] = detailTx
    ? [
        ['Keterangan', detailTx.title],
        ['Waktu', `${formatDateId(detailTx.date, 'long')}, ${detailTx.time}`],
        ['Kategori', detailTx.category],
        ['Metode bayar', detailTx.paymentMethod],
        ['Lokasi', detailTx.location ? `${detailTx.location}, ${detailTx.district}` : detailTx.district],
        ['Sumber', detailTx.receiptSource === 'ocr' ? 'Dipindai dari struk' : 'Dicatat manual'],
        ...(detailTx.notes ? ([['Catatan', detailTx.notes]] as [string, string][]) : []),
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1">
            <Search
              className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-3"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari toko, lokasi, atau catatan"
              aria-label="Cari transaksi"
              className={cn(fieldClass, 'pl-10')}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter kategori"
              className={cn(fieldClass, 'px-2 sm:w-auto sm:px-3')}
            >
              <option value="all">Semua kategori</option>
              {ALL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              aria-label="Filter wilayah"
              className={cn(fieldClass, 'px-2 sm:w-auto sm:px-3')}
            >
              <option value="all">Semua wilayah</option>
              {DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Segmented
            label="Jenis transaksi"
            value={typeFilter}
            onChange={setTypeFilter}
            options={[
              { id: 'all', label: 'Semua', count: typeCounts.all },
              { id: 'expense', label: 'Keluar', count: typeCounts.expense, dot: 'var(--out-fill)' },
              { id: 'income', label: 'Masuk', count: typeCounts.income, dot: 'var(--good-fill)' },
            ]}
          />
          {hasFilter && (
            <button type="button" onClick={resetFilters} className={linkButton}>
              Hapus filter
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_290px]">
      {filtered.length === 0 ? (
        <Card className="space-y-4 py-12 text-center">
          <div className="space-y-1">
            <p className="font-bold text-ink">Tidak ada transaksi yang cocok</p>
            <p className="text-sm text-ink-3">Ubah kata kunci atau filter, atau catat transaksi baru.</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {hasFilter && (
              <button type="button" onClick={resetFilters} className={btnSecondary}>
                Hapus filter
              </button>
            )}
            <button type="button" onClick={onAddNew} className={btnPrimary}>
              <Plus className="h-4 w-4" />
              Catat transaksi
            </button>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(({ date, items, inc, exp }) => (
            <Card
              key={date}
              aria-label={formatDateId(date, 'long')}
              className="overflow-hidden p-0 sm:p-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b-2 border-line bg-sunken px-4 py-2 sm:px-5">
                <h2 className="text-base font-medium text-ink">{formatDateId(date, 'long')}</h2>
                <p className="flex gap-3 text-sm font-bold tabular-nums">
                  <span className="sr-only">Total:</span>
                  {exp > 0 && <span className="text-out">- {formatRupiah(exp)}</span>}
                  {inc > 0 && <span className="text-in">+ {formatRupiah(inc)}</span>}
                </p>
              </div>

              <ul className="divide-y divide-line md:hidden">
                {items.map((tx) => (
                  <TransactionRow key={tx.id} tx={tx} onOpen={setDetailTx} showDate={false} />
                ))}
              </ul>

              <ul className="hidden divide-y divide-line md:block">
                {items.map((tx) => (
                  <li
                    key={tx.id}
                    className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto_auto] items-center gap-4 py-2.5 pr-3 pl-5 text-sm transition-colors hover:bg-sunken/60"
                  >
                    <button
                      type="button"
                      onClick={() => setDetailTx(tx)}
                      className="group flex min-w-0 items-center gap-3 text-left"
                    >
                      <CategoryIcon category={tx.category} />
                      <span className="min-w-0">
                        <span className="block truncate font-display text-base font-medium text-ink group-hover:underline">
                          {tx.merchant}
                        </span>
                        <span className="block truncate text-[13px] text-ink-3">
                          {tx.title}
                          {tx.receiptSource === 'ocr' && ', dari struk'}
                        </span>
                      </span>
                    </button>
                    <span className="truncate text-ink-2">{tx.category}</span>
                    <span className="min-w-0 text-ink-2">
                      <span className="block truncate">{tx.district}</span>
                      <span className="block truncate text-[13px] text-ink-3">
                        {tx.paymentMethod}
                      </span>
                    </span>
                    <span className="min-w-28 text-right">
                      <SignedAmount tx={tx} className="text-[15px]" />
                      <span className="block text-[13px] text-ink-3 tabular-nums">{tx.time}</span>
                    </span>
                    <span className="inline-flex">
                      <IconButton aria-label={`Ubah ${tx.merchant}`} onClick={() => onEdit(tx)}>
                        <Pencil className="h-4 w-4" />
                      </IconButton>
                      <IconButton
                        tone="danger"
                        aria-label={`Hapus ${tx.merchant}`}
                        onClick={() => onDelete(tx.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </IconButton>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

        <aside className="order-first space-y-4 xl:order-none">
          <Card className="p-4 sm:p-5">
            <h2 className="mb-3 text-lg font-semibold text-ink">
              Rekap {filtered.length} transaksi
            </h2>
            <dl className="flex flex-wrap gap-x-6 gap-y-2.5 xl:block xl:space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-2">Masuk</dt>
                <dd>
                  <Pill tone="in">+ {formatRupiah(filteredTotal.inc)}</Pill>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-2">Keluar</dt>
                <dd>
                  <Pill tone="out">- {formatRupiah(filteredTotal.exp)}</Pill>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 xl:border-t-2 xl:border-line xl:pt-3">
                <dt className="text-ink-2">Selisih</dt>
                <dd>
                  <Pill tone="warn">{formatRupiah(filteredTotal.inc - filteredTotal.exp)}</Pill>
                </dd>
              </div>
            </dl>
          </Card>
          <button type="button" onClick={handleExportCsv} className={`${btnSecondary} w-full`}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Unduh CSV
          </button>
        </aside>
      </div>

      {detailTx && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Rincian transaksi"
        >
          <div onClick={() => setDetailTx(null)} className="fixed inset-0 bg-slate-950/55" />
          <div className="relative z-10 max-h-[90dvh] w-full max-w-md space-y-5 overflow-y-auto rounded-t-2xl border-2 border-edge bg-surface p-6 sm:rounded-2xl">
            <div className="flex items-start gap-3">
              <CategoryIcon category={detailTx.category} className="h-11 w-11" />
              <div className="min-w-0 flex-1">
                <h3 className="text-lg leading-tight font-bold text-ink">{detailTx.merchant}</h3>
                <p className="text-sm text-ink-3">
                  {detailTx.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                </p>
              </div>
              <IconButton
                aria-label="Tutup rincian"
                onClick={() => setDetailTx(null)}
                className="-mt-1 -mr-2"
              >
                <X className="h-5 w-5" />
              </IconButton>
            </div>

            <SignedAmount tx={detailTx} className="block text-3xl font-extrabold tracking-tight" />

            <dl className="divide-y divide-line border-y border-line text-sm">
              {details.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-6 py-2.5">
                  <dt className="shrink-0 text-ink-3">{label}</dt>
                  <dd className="text-right font-medium text-ink">{value}</dd>
                </div>
              ))}
              {detailTx.itemsSummary && (
                <div className="space-y-1.5 py-3">
                  <dt className="inline-flex items-center gap-1.5 text-ink-3">
                    <Receipt className="h-4 w-4" aria-hidden="true" />
                    Barang di struk
                  </dt>
                  <dd className="rounded-lg bg-sunken p-3 leading-relaxed text-ink-2">
                    {detailTx.itemsSummary}
                  </dd>
                </div>
              )}
            </dl>

            <div className="flex justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const { id } = detailTx;
                  setDetailTx(null);
                  onDelete(id);
                }}
                className={`${btnQuiet} hover:bg-out-soft hover:text-out`}
              >
                <Trash2 className="h-4 w-4" />
                Hapus
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = detailTx;
                  setDetailTx(null);
                  onEdit(target);
                }}
                className={btnPrimary}
              >
                <Pencil className="h-4 w-4" />
                Ubah transaksi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
