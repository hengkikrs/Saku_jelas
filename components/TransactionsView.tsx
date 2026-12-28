'use client';

import React, { useMemo, useState } from 'react';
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

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari toko, keterangan, lokasi, atau catatan..."
              aria-label="Cari transaksi"
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B1117] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'expense', label: 'Keluar' },
                  { id: 'income', label: 'Masuk' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTypeFilter(item.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    typeFilter === item.id
                      ? 'bg-white dark:bg-[#111923] text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter kategori"
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            >
              <option value="all">Semua Kategori</option>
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
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1117] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            >
              <option value="all">Semua Wilayah</option>
              {DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh CSV
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800/80">
          <span>
            Menampilkan <strong className="text-slate-900 dark:text-slate-100 tabular-nums">{filtered.length}</strong> transaksi
            <span aria-hidden="true"> · </span>
            Masuk <span className="font-mono tabular-nums text-teal-700 dark:text-teal-400">{formatRupiah(filteredTotal.inc)}</span>
            <span aria-hidden="true"> · </span>
            Keluar <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">{formatRupiah(filteredTotal.exp)}</span>
          </span>
          {(search || typeFilter !== 'all' || categoryFilter !== 'all' || districtFilter !== 'all') && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-[#0F766E] dark:text-teal-400 font-medium hover:underline"
            >
              Reset Filter
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Belum ada transaksi yang sesuai dengan filter Anda
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Coba ubah kata kunci pencarian atau tambahkan transaksi baru.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Tampilkan Semua
              </button>
              <button
                type="button"
                onClick={onAddNew}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                Catat Transaksi
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                  <th className="py-3 px-5">Tanggal</th>
                  <th className="py-3 px-4">Merchant & Keterangan</th>
                  <th className="py-3 px-4 hidden md:table-cell">Kategori</th>
                  <th className="py-3 px-4 hidden lg:table-cell">Wilayah</th>
                  <th className="py-3 px-4 hidden sm:table-cell">Metode</th>
                  <th className="py-3 px-4 text-right">Nominal</th>
                  <th className="py-3 px-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                {filtered.map((tx) => (
                  <tr
                    key={tx.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors"
                  >
                    <td className="py-3 px-5 whitespace-nowrap">
                      <span className="font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                        {formatDateId(tx.date)}
                      </span>
                      <span className="block font-mono text-[11px] text-slate-400 tabular-nums">
                        {tx.time}
                      </span>
                    </td>
                    <td className="py-3 px-4 min-w-[180px]">
                      <button
                        type="button"
                        onClick={() => setDetailTx(tx)}
                        className="text-left group"
                      >
                        <p className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-[#0F766E] dark:group-hover:text-teal-400 transition-colors">
                          {tx.merchant}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                          {tx.title}
                          {tx.receiptSource === 'ocr' ? ' · Struk OCR' : ''}
                        </p>
                      </button>
                    </td>
                    <td className="py-3 px-4 hidden md:table-cell text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {tx.category}
                    </td>
                    <td className="py-3 px-4 hidden lg:table-cell text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {tx.district}
                    </td>
                    <td className="py-3 px-4 hidden sm:table-cell text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {tx.paymentMethod}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          tx.type === 'income'
                            ? 'text-teal-700 dark:text-teal-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatRupiah(tx.amount)}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(tx)}
                          aria-label={`Ubah ${tx.merchant}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(tx.id)}
                          aria-label={`Hapus ${tx.merchant}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Transaction Detail Modal */}
      {detailTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Rincian transaksi"
        >
          <div
            onClick={() => setDetailTx(null)}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
          />
          <div className="relative z-10 w-full max-w-md bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {detailTx.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                  <span aria-hidden="true"> · </span>
                  {detailTx.receiptSource === 'ocr' ? 'Dipindai dari Struk' : 'Input Manual'}
                </p>
                <h3 className="text-lg font-semibold font-[var(--font-jakarta)] text-slate-900 dark:text-slate-100 mt-0.5">
                  {detailTx.merchant}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailTx(null)}
                aria-label="Tutup rincian"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p
              className={`text-2xl font-semibold font-mono tabular-nums ${
                detailTx.type === 'income'
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {detailTx.type === 'income' ? '+' : '-'}
              {formatRupiah(detailTx.amount)}
            </p>

            <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              <div className="py-2 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Keterangan</dt>
                <dd className="text-slate-900 dark:text-slate-100 text-right">{detailTx.title}</dd>
              </div>
              <div className="py-2 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Tanggal & Jam</dt>
                <dd className="text-slate-900 dark:text-slate-100 font-mono tabular-nums text-right">
                  {formatDateId(detailTx.date, 'long')} · {detailTx.time}
                </dd>
              </div>
              <div className="py-2 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Kategori</dt>
                <dd className="text-slate-900 dark:text-slate-100 text-right">{detailTx.category}</dd>
              </div>
              <div className="py-2 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Metode Bayar</dt>
                <dd className="text-slate-900 dark:text-slate-100 text-right">{detailTx.paymentMethod}</dd>
              </div>
              <div className="py-2 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Lokasi</dt>
                <dd className="text-slate-900 dark:text-slate-100 text-right">
                  {detailTx.location || '-'} ({detailTx.district})
                </dd>
              </div>
              {detailTx.notes && (
                <div className="py-2 space-y-1">
                  <dt className="text-slate-500 dark:text-slate-400">Catatan</dt>
                  <dd className="text-slate-800 dark:text-slate-200">{detailTx.notes}</dd>
                </div>
              )}
              {detailTx.itemsSummary && (
                <div className="py-2 space-y-1">
                  <dt className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5" />
                    Rincian Item Struk
                  </dt>
                  <dd className="text-xs font-mono leading-relaxed text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 p-3 rounded-lg">
                    {detailTx.itemsSummary}
                  </dd>
                </div>
              )}
            </dl>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const target = detailTx;
                  setDetailTx(null);
                  onEdit(target);
                }}
                className="px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-medium"
              >
                Ubah Transaksi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
