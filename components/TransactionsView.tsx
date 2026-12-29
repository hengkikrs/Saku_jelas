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

  // Daftar ponsel dikelompokkan per tanggal; urutannya mengikuti `filtered`
  const groupedByDate = useMemo(() => {
    const groups = new Map<string, TransactionItem[]>();
    for (const t of filtered) {
      const list = groups.get(t.date);
      if (list) list.push(t);
      else groups.set(t.date, [t]);
    }
    return Array.from(groups.entries());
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
    a.download = `sakujelas-transaksi-${new Date().toISOString().slice(0, 10)}.csv`;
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
      <Card className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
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
          <Segmented
            label="Jenis transaksi"
            value={typeFilter}
            onChange={setTypeFilter}
            className="w-full sm:w-fit"
            options={[
              { id: 'all', label: 'Semua' },
              { id: 'expense', label: 'Keluar' },
              { id: 'income', label: 'Masuk' },
            ]}
          />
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

        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line pt-4">
          <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <div className="flex gap-1.5">
              <dt className="text-ink-3">Ditemukan</dt>
              <dd className="font-bold text-ink tabular-nums">{filtered.length}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="text-ink-3">Masuk</dt>
              <dd className="font-bold text-in tabular-nums">{formatRupiah(filteredTotal.inc)}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="text-ink-3">Keluar</dt>
              <dd className="font-bold text-out tabular-nums">{formatRupiah(filteredTotal.exp)}</dd>
            </div>
          </dl>
          <div className="flex items-center gap-5">
            {hasFilter && (
              <button type="button" onClick={resetFilters} className={linkButton}>
                Hapus filter
              </button>
            )}
            <button type="button" onClick={handleExportCsv} className={linkButton}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Unduh CSV
            </button>
          </div>
        </div>
      </Card>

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
        <Card className="overflow-hidden p-0 sm:p-0">
          {/* Ponsel: daftar per tanggal, nominal selalu terlihat */}
          <div className="md:hidden">
            {groupedByDate.map(([date, items]) => (
              <section key={date} aria-label={formatDateId(date, 'long')}>
                <h3 className="border-y border-line bg-sunken px-4 py-2 text-xs font-semibold tracking-normal text-ink-2">
                  {formatDateId(date, 'long')}
                </h3>
                <ul className="divide-y divide-line">
                  {items.map((tx) => (
                    <TransactionRow key={tx.id} tx={tx} onOpen={setDetailTx} showDate={false} />
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-sunken text-xs text-ink-2">
                  <th className="px-6 py-3 font-semibold">Transaksi</th>
                  <th className="px-4 py-3 font-semibold">Tanggal</th>
                  <th className="hidden px-4 py-3 font-semibold xl:table-cell">Kategori</th>
                  <th className="hidden px-4 py-3 font-semibold lg:table-cell">Wilayah</th>
                  <th className="hidden px-4 py-3 font-semibold xl:table-cell">Metode</th>
                  <th className="px-4 py-3 text-right font-semibold">Nominal</th>
                  <th className="px-6 py-3">
                    <span className="sr-only">Aksi</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((tx) => (
                  <tr key={tx.id} className="transition-colors hover:bg-sunken">
                    <td className="px-6 py-3">
                      <button
                        type="button"
                        onClick={() => setDetailTx(tx)}
                        className="group flex items-center gap-3 text-left"
                      >
                        <CategoryIcon category={tx.category} />
                        <span className="min-w-0">
                          <span className="block font-semibold text-ink group-hover:text-brand-ink">
                            {tx.merchant}
                          </span>
                          <span className="block max-w-[260px] truncate text-xs text-ink-3">
                            {tx.title}
                            {tx.receiptSource === 'ocr' && ', dari struk'}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-ink-2 tabular-nums">
                      {formatDateId(tx.date)}
                      <span className="block text-xs text-ink-3">{tx.time}</span>
                    </td>
                    <td className="hidden px-4 py-3 whitespace-nowrap text-ink-2 xl:table-cell">
                      {tx.category}
                    </td>
                    <td className="hidden px-4 py-3 whitespace-nowrap text-ink-2 lg:table-cell">
                      {tx.district}
                    </td>
                    <td className="hidden px-4 py-3 whitespace-nowrap text-ink-2 xl:table-cell">
                      {tx.paymentMethod}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <SignedAmount tx={tx} />
                    </td>
                    <td className="px-6 py-3 text-right whitespace-nowrap">
                      <span className="-mr-2 inline-flex">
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {detailTx && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Rincian transaksi"
        >
          <div onClick={() => setDetailTx(null)} className="fixed inset-0 bg-slate-950/55" />
          <div className="relative z-10 max-h-[90dvh] w-full max-w-md space-y-5 overflow-y-auto rounded-t-2xl bg-surface p-6 shadow-xl sm:rounded-2xl">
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
