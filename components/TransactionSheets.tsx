'use client';

import React from 'react';
import { ExternalLink, Pencil, Receipt, Trash2, X } from 'lucide-react';
import { formatDateId, formatRupiah } from '@/lib/finance-utils';
import { regionOf } from '@/lib/geo';
import { formatLatLng } from '@/lib/maps-link';
import { readItems } from '@/lib/receipt-sums';
import type { TransactionItem } from '@/lib/types';
import { Ikon } from './Ikon';
import { ItemsTable } from './ItemsEditor';
import { TransactionPhoto } from './Photo';
import { Sheet } from './Sheet';
import { useAccountName, useStore } from './StoreProvider';
import { TransactionRow } from './TransactionRow';
import { CategoryIcon, IconButton, Pill, SignedAmount, btnPrimary, btnQuiet, linkButton } from './ui';

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function TransactionDetail({
  tx,
  onClose,
  onEdit,
  onDelete,
}: {
  tx: TransactionItem;
  onClose: () => void;
  onEdit: (tx: TransactionItem) => void;
  onDelete: (id: string) => void;
}) {
  const { categories } = useStore();
  const region = regionOf(tx);
  const items = readItems(tx.itemsSummary);
  const account = useAccountName()(tx);
  const point = tx.lat !== undefined && tx.lng !== undefined ? formatLatLng({ lat: tx.lat, lng: tx.lng }) : '';
  const details: [string, React.ReactNode][] = [
    ['Keterangan', tx.title],
    ['Waktu', `${formatDateId(tx.date, 'long')}, ${tx.time}`],
    ['Kategori', categories.name(tx.category)],
    ['Metode bayar', tx.paymentMethod],
    ...(account ? ([['Akun', account]] as [string, string][]) : []),
    ['Wilayah', region],
    ...(tx.location && tx.location !== region ? ([['Lokasi', tx.location]] as [string, string][]) : []),
    ...(point
      ? ([
          [
            'Lat, long',
            <a
              key="titik"
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(point)}`}
              target="_blank"
              rel="noreferrer"
              className={linkButton}
            >
              {point}
              <ExternalLink className="h-3.5 w-3.5" aria-label="buka di Google Maps" />
            </a>,
          ],
        ] as [string, React.ReactNode][])
      : []),
    ['Sumber', tx.receiptSource === 'ocr' ? 'Dipindai dari struk' : 'Dicatat manual'],
    ...(tx.notes ? ([['Catatan', tx.notes]] as [string, string][]) : []),
  ];

  return (
    <Sheet label="Rincian transaksi" onClose={onClose} className="space-y-5 p-6">
      <div className="flex items-start gap-3">
        <CategoryIcon category={tx.category} className="h-12 w-12" />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg leading-tight font-bold wrap-anywhere text-ink">{tx.merchant}</h3>
          <p className="text-sm text-ink-3">{tx.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}</p>
        </div>
        <IconButton aria-label="Tutup rincian" onClick={onClose} className="-mt-1 -mr-2">
          <X className="h-5 w-5" />
        </IconButton>
      </div>

      <SignedAmount tx={tx} className="block text-3xl font-extrabold tracking-tight" />

      <TransactionPhoto id={tx.id} merchant={tx.merchant} className="block h-52 w-full rounded-xl" />

      <dl className="divide-y divide-line border-y border-line text-sm">
        {details.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-6 py-2.5">
            <dt className="shrink-0 text-ink-3">{label}</dt>
            <dd className="min-w-0 text-right font-medium wrap-anywhere text-ink">{value}</dd>
          </div>
        ))}
        {tx.itemsSummary && (
          <div className="space-y-1.5 py-3">
            <dt className="inline-flex items-center gap-1.5 text-ink-3">
              <Receipt className="h-4 w-4" aria-hidden="true" />
              Barang di struk
            </dt>
            <dd>
              {items ? (
                <ItemsTable list={items} />
              ) : (
                <p className="rounded-lg bg-sunken p-3 leading-relaxed text-ink-2">{tx.itemsSummary}</p>
              )}
            </dd>
          </div>
        )}
      </dl>

      <div className="flex justify-between gap-2">
        <button
          type="button"
          onClick={() => onDelete(tx.id)}
          className={`${btnQuiet} hover:bg-out-soft hover:text-out`}
        >
          <Trash2 className="h-4 w-4" />
          Hapus
        </button>
        <button type="button" onClick={() => onEdit(tx)} className={btnPrimary}>
          <Pencil className="h-4 w-4" />
          Ubah transaksi
        </button>
      </div>
    </Sheet>
  );
}

/** Semua transaksi pada satu tanggal, dibuka dari kalender. */
export function DaySheet({
  date,
  transactions,
  onClose,
  onOpen,
}: {
  date: string;
  /** Seluruh catatan; disaring di sini supaya langsung ikut berubah setelah diedit */
  transactions: TransactionItem[];
  onClose: () => void;
  onOpen: (tx: TransactionItem) => void;
}) {
  const items = transactions.filter((t) => t.date === date);
  const sum = (type: TransactionItem['type']) =>
    items.reduce((total, t) => (t.type === type ? total + t.amount : total), 0);
  const income = sum('income');
  const expense = sum('expense');
  const day = DAY_NAMES[new Date(`${date}T12:00:00`).getDay()];

  return (
    <Sheet label={`Transaksi ${formatDateId(date, 'long')}`} onClose={onClose} className="max-w-lg">
      <div className="sticky top-0 z-10 border-b-2 border-line bg-surface px-4 pt-4 pb-3 sm:px-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Ikon name="kalender" className="h-11 w-11" />
            <div className="min-w-0">
              <h3 className="text-lg leading-tight font-semibold text-ink">
                {day}, {formatDateId(date, 'long')}
              </h3>
              <p className="text-sm text-ink-3">{items.length} transaksi</p>
            </div>
          </div>
          <IconButton aria-label="Tutup rincian tanggal" onClick={onClose} className="-mr-2">
            <X className="h-5 w-5" />
          </IconButton>
        </div>
        {items.length > 0 && (
          <p className="mt-2.5 flex flex-wrap gap-2 text-sm">
            {income > 0 && <Pill tone="in">Masuk {formatRupiah(income)}</Pill>}
            {expense > 0 && <Pill tone="out">Keluar {formatRupiah(expense)}</Pill>}
          </p>
        )}
      </div>
      {items.length === 0 ? (
        <p className="px-6 py-10 text-center text-sm text-ink-3">Tidak ada transaksi pada tanggal ini.</p>
      ) : (
        <ul className="divide-y divide-line pb-[env(safe-area-inset-bottom)]">
          {items.map((tx) => (
            <TransactionRow key={tx.id} tx={tx} onOpen={onOpen} showDate={false} />
          ))}
        </ul>
      )}
    </Sheet>
  );
}
