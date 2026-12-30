'use client';

import React from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { pocketIdOf, transferKind, transferLabel } from '@/lib/accounts';
import { formatDateId, formatRupiah } from '@/lib/finance-utils';
import { regionOf } from '@/lib/geo';
import type { TransactionItem, TransferItem } from '@/lib/types';
import { usePhotoUrl } from './Photo';
import { useStore } from './StoreProvider';
import { CategoryIcon, IconButton, SignedAmount, TintIcon } from './ui';

/** Foto transaksi dengan ikon kategori di sudutnya, atau ikon kategori saja bila tidak ada foto. */
export function TransactionThumb({ tx }: { tx: TransactionItem }) {
  const url = usePhotoUrl(tx.id);
  if (!url) return <CategoryIcon category={tx.category} />;
  return (
    <span className="relative h-11 w-11 shrink-0">
      {/* eslint-disable-next-line @next/next/no-img-element -- foto pengguna dari perangkat (blob:) */}
      <img src={url} alt="" className="h-full w-full rounded-xl border-2 border-line-strong object-cover" />
      <CategoryIcon category={tx.category} className="absolute -right-1.5 -bottom-1.5 h-6 w-6 rounded-lg border" />
    </span>
  );
}

/** Satu baris transaksi, dipakai di Ringkasan, Peta, rincian tanggal, dan Transaksi versi ponsel. */
export function TransactionRow({
  tx,
  onOpen,
  onEdit,
  onDelete,
  showDate = true,
}: {
  tx: TransactionItem;
  onOpen: (tx: TransactionItem) => void;
  onEdit?: (tx: TransactionItem) => void;
  onDelete?: (id: string) => void;
  showDate?: boolean;
}) {
  return (
    <li className="flex items-center gap-2 px-4 py-3 transition-colors hover:bg-sunken sm:px-6">
      <button
        type="button"
        onClick={() => onOpen(tx)}
        aria-label={`Lihat rincian ${tx.merchant}`}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <TransactionThumb tx={tx} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-base font-medium text-ink">{tx.merchant}</span>
          <span className="mt-0.5 block truncate text-[13px] text-ink-3">
            {showDate ? formatDateId(tx.date) : tx.time}, {regionOf(tx)}
            {tx.receiptSource === 'ocr' && ', dari struk'}
          </span>
        </span>
        <SignedAmount tx={tx} className="text-sm" />
      </button>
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

/** Transfer antar akun atau setoran kantong. Dengan `side`, nominalnya diberi tanda dari sudut pandang akun itu. */
export function TransferRow({
  transfer,
  onEdit,
  onDelete,
  side,
  showDate = true,
}: {
  transfer: TransferItem;
  onEdit: (transfer: TransferItem) => void;
  onDelete: (id: string) => void;
  side?: string;
  showDate?: boolean;
}) {
  const { wealth, goals } = useStore();
  const label = transferLabel(transfer, { accounts: wealth.accounts, goals });
  const pocket = pocketIdOf(transfer.from) || pocketIdOf(transfer.to);
  const sign = side === transfer.to ? '+ ' : side === transfer.from ? '- ' : '';
  return (
    <li className="flex items-center gap-2 px-4 py-3 transition-colors hover:bg-sunken sm:px-6">
      <button
        type="button"
        onClick={() => onEdit(transfer)}
        aria-label={`Ubah transfer ${label}`}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <TintIcon color={pocket ? '#ecb955' : '#7fb0bd'} icon={pocket ? 'celeng' : 'transfer'} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-base font-medium text-ink">{label}</span>
          <span className="mt-0.5 block truncate text-[13px] text-ink-3">
            {showDate ? formatDateId(transfer.date) : transfer.time}, {transfer.notes || transferKind(transfer).toLowerCase()}
          </span>
        </span>
        <span className="text-sm font-extrabold whitespace-nowrap text-ink tabular-nums">
          {sign}
          {formatRupiah(transfer.amount)}
        </span>
      </button>
      <IconButton
        tone="danger"
        aria-label={`Hapus transfer ${label}`}
        onClick={() => onDelete(transfer.id)}
        className="-mr-2"
      >
        <Trash2 className="h-4 w-4" />
      </IconButton>
    </li>
  );
}
