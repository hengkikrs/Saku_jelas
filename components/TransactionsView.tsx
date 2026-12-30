'use client';

import React, { useMemo, useState } from 'react';
import { accountOf, transferLabel } from '@/lib/accounts';
import { cn, downloadText } from '@/lib/utils';
import {
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  buildTransactionsCsv,
  formatDateId,
  formatRupiah,
  getTodayDateStr,
  untilToday,
} from '@/lib/finance-utils';
import { listRegions, regionOf } from '@/lib/geo';
import type { AccountItem, TransactionItem, TransferItem } from '@/lib/types';
import { useStore } from './StoreProvider';
import { TransactionRow, TransactionThumb, TransferRow } from './TransactionRow';
import {
  Card,
  CategoryOptions,
  IconButton,
  Pill,
  Segmented,
  SignedAmount,
  btnPrimary,
  btnSecondary,
  fieldClass,
  linkButton,
} from './ui';

interface TransactionsViewProps {
  /** Catatan pada periode terpilih, termasuk yang tanggalnya belum tiba */
  transactions: TransactionItem[];
  /** Seluruh catatan, supaya pilihan wilayah tidak berubah-ubah mengikuti periode */
  allTransactions: TransactionItem[];
  /** Transfer pada periode yang sama */
  transfers: TransferItem[];
  accounts: AccountItem[];
  /** 'all' atau id akun; disimpan di luar supaya bisa dibuka dari halaman Akun */
  accountChoice: string;
  onAccountChoice: (id: string) => void;
  onEditTransfer: (transfer: TransferItem) => void;
  onDeleteTransfer: (id: string) => void;
  onAddNew: () => void;
  onOpen: (tx: TransactionItem) => void;
  onEdit: (tx: TransactionItem) => void;
  onDelete: (id: string) => void;
}

export function TransactionsView({
  transactions,
  allTransactions,
  transfers,
  accounts,
  accountChoice,
  onAccountChoice,
  onEditTransfer,
  onDeleteTransfer,
  onAddNew,
  onOpen,
  onEdit,
  onDelete,
}: TransactionsViewProps) {
  const { categories } = useStore();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'expense' | 'income' | 'transfer'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [regionChoice, setRegionChoice] = useState<string>('all');
  const regions = useMemo(() => listRegions(allTransactions), [allTransactions]);
  // Wilayah yang catatan terakhirnya dihapus tidak boleh menyembunyikan semua transaksi
  const regionFilter = regions.includes(regionChoice) ? regionChoice : 'all';

  // Akun yang sudah dihapus tidak boleh menyembunyikan semua catatan
  const accountFilter = accounts.some((a) => a.id === accountChoice) ? accountChoice : 'all';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (regionFilter !== 'all' && regionOf(t) !== regionFilter) return false;
      if (accountFilter !== 'all' && accountOf(t, accounts)?.id !== accountFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.merchant} ${t.location} ${regionOf(t)} ${categories.name(t.category)} ${t.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, search, typeFilter, categoryFilter, regionFilter, accountFilter, accounts, categories]);

  // Transfer tidak punya kategori dan wilayah, jadi hilang saat salah satunya disaring
  const shownTransfers = useMemo(() => {
    if ((typeFilter !== 'all' && typeFilter !== 'transfer') || categoryFilter !== 'all' || regionFilter !== 'all') return [];
    const q = search.trim().toLowerCase();
    return transfers.filter(
      (t) =>
        (accountFilter === 'all' || t.from === accountFilter || t.to === accountFilter) &&
        (!q || `transfer ${transferLabel(t, accounts)} ${t.notes}`.toLowerCase().includes(q))
    );
  }, [transfers, search, typeFilter, categoryFilter, regionFilter, accountFilter, accounts]);
  // Yang tanggalnya belum tiba tetap terdaftar, tetapi belum dijumlahkan, sama seperti saldo akun
  const today = getTodayDateStr();
  const counted = useMemo(() => untilToday(filtered, today), [filtered, today]);
  const countedTransfers = untilToday(shownTransfers, today);
  const upcoming = filtered.length - counted.length + shownTransfers.length - countedTransfers.length;
  const transferTotal = countedTransfers.reduce(
    (sum, t) => sum + (accountFilter === t.from ? -t.amount : t.amount),
    0
  );

  const filteredTotal = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const t of counted) {
      if (t.type === 'income') inc += t.amount;
      else exp += t.amount;
    }
    return { inc, exp };
  }, [counted]);

  const typeCounts = useMemo(() => {
    const income = transactions.filter((t) => t.type === 'income').length;
    return {
      all: transactions.length + transfers.length,
      income,
      expense: transactions.length - income,
      transfer: transfers.length,
    };
  }, [transactions, transfers]);

  // Dikelompokkan per tanggal, terbaru di atas
  const groupedByDate = useMemo(() => {
    const groups = new Map<
      string,
      { date: string; items: TransactionItem[]; transfers: TransferItem[]; inc: number; exp: number }
    >();
    const groupOf = (date: string) => {
      const group = groups.get(date) ?? { date, items: [], transfers: [], inc: 0, exp: 0 };
      groups.set(date, group);
      return group;
    };
    for (const t of filtered) {
      const group = groupOf(t.date);
      group.items.push(t);
      if (t.type === 'income') group.inc += t.amount;
      else group.exp += t.amount;
    }
    for (const t of shownTransfers) groupOf(t.date).transfers.push(t);
    return [...groups.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [filtered, shownTransfers]);

  const hasFilter =
    Boolean(search) || typeFilter !== 'all' || categoryFilter !== 'all' || regionFilter !== 'all' || accountFilter !== 'all';

  const handleExportCsv = () =>
    downloadText('cuanchill-transaksi', 'csv', buildTransactionsCsv(filtered, accounts, shownTransfers, categories.name));

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setCategoryFilter('all');
    setRegionChoice('all');
    onAccountChoice('all');
  };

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
            {accounts.length > 1 && (
              <select
                value={accountFilter}
                onChange={(e) => onAccountChoice(e.target.value)}
                aria-label="Filter akun"
                className={cn(fieldClass, 'px-2 max-sm:col-span-2 sm:w-auto sm:px-3')}
              >
                <option value="all">Semua akun</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter kategori"
              className={cn(fieldClass, 'px-2 sm:w-auto sm:px-3')}
            >
              <option value="all">Semua kategori</option>
              <CategoryOptions of="all" />
            </select>
            <select
              value={regionFilter}
              onChange={(e) => setRegionChoice(e.target.value)}
              aria-label="Filter wilayah"
              className={cn(fieldClass, 'px-2 sm:w-auto sm:px-3')}
            >
              <option value="all">Semua wilayah</option>
              {regions.map((region) => (
                <option key={region} value={region}>
                  {region}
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
              ...(typeCounts.transfer > 0
                ? [{ id: 'transfer' as const, label: 'Transfer', count: typeCounts.transfer, dot: '#7fb0bd' }]
                : []),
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
      {groupedByDate.length === 0 ? (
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
          {groupedByDate.map(({ date, items, transfers: moved, inc, exp }) => (
            <Card
              key={date}
              aria-label={formatDateId(date, 'long')}
              className="overflow-hidden p-0 sm:p-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b-2 border-line bg-sunken px-4 py-2 sm:px-5">
                <h2 className="text-base font-medium text-ink">
                  {formatDateId(date, 'long')}
                  {date > today && <span className="ml-2 text-sm font-normal text-ink-3">belum tiba</span>}
                </h2>
                <p className="flex gap-3 text-sm font-bold tabular-nums">
                  <span className="sr-only">Total:</span>
                  {exp > 0 && <span className="text-out">- {formatRupiah(exp)}</span>}
                  {inc > 0 && <span className="text-in">+ {formatRupiah(inc)}</span>}
                </p>
              </div>

              <ul className="divide-y divide-line md:hidden">
                {items.map((tx) => (
                  <TransactionRow key={tx.id} tx={tx} onOpen={onOpen} showDate={false} />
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
                      onClick={() => onOpen(tx)}
                      className="group flex min-w-0 items-center gap-3 text-left"
                    >
                      <TransactionThumb tx={tx} />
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
                    <span className="truncate text-ink-2">{categories.name(tx.category)}</span>
                    <span className="min-w-0 text-ink-2">
                      <span className="block truncate">{regionOf(tx)}</span>
                      <span className="block truncate text-[13px] text-ink-3">
                        {tx.paymentMethod}
                        {accounts.length > 1 && `, ${accountOf(tx, accounts)?.name}`}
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
              {moved.length > 0 && (
                <ul className={cn('divide-y divide-line', items.length > 0 && 'border-t border-line')}>
                  {moved.map((t) => (
                    <TransferRow
                      key={t.id}
                      transfer={t}
                      accounts={accounts}
                      side={accountFilter}
                      showDate={false}
                      onEdit={onEditTransfer}
                      onDelete={onDeleteTransfer}
                    />
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}

        <aside className="order-first space-y-4 xl:order-none">
          <Card className="p-4 sm:p-5">
            <h2 className="mb-3 text-lg font-semibold text-ink">
              Rekap {counted.length} transaksi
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
              {countedTransfers.length > 0 && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-2">Transfer</dt>
                  <dd>
                    <Pill tone="plain">{formatRupiah(transferTotal)}</Pill>
                  </dd>
                </div>
              )}
            </dl>
            {upcoming > 0 && (
              <p className="mt-3 text-sm text-ink-3">
                {upcoming} catatan bertanggal nanti belum dihitung.
              </p>
            )}
          </Card>
          <button type="button" onClick={handleExportCsv} className={`${btnSecondary} w-full`}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Unduh CSV
          </button>
        </aside>
      </div>
    </div>
  );
}
