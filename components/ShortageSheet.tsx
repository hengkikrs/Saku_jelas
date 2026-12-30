'use client';

import React, { useId, useState } from 'react';
import type { Shortage } from '@/lib/accounts';
import { formatRupiah } from '@/lib/finance-utils';
import { AccountIcon, btnPrimary, btnQuiet, btnSecondary, fieldClass, linkButton } from './ui';
import { Sheet } from './Sheet';

/** 'debt': biarkan minus sebagai utang; {from}: tutup dari akun lain; 'fix': saldonya yang keliru; null: kembali ke form */
export type ShortageAnswer = 'debt' | { from: string } | 'fix' | null;

/** Ditanyakan sebelum uang keluar dari akun yang saldonya tidak cukup. */
export function ShortageSheet({ shortage, onAnswer }: { shortage: Shortage; onAnswer: (answer: ShortageAnswer) => void }) {
  const id = useId();
  const { account, balance, amount, short, sources } = shortage;
  const [from, setFrom] = useState(sources[0]?.account.id ?? '');
  const title = `Saldo ${account.name} tidak cukup`;

  return (
    <Sheet label={title} onClose={() => onAnswer(null)} className="space-y-4 p-6">
      <div className="flex items-center gap-3">
        <AccountIcon kind={account.kind} className="h-12 w-12" />
        <h3 className="min-w-0 flex-1 text-xl leading-tight font-semibold text-ink">{title}</h3>
      </div>
      <dl className="divide-y divide-line border-y border-line text-sm tabular-nums">
        {(
          [
            ['Saldo sekarang', balance],
            ['Yang akan keluar', amount],
            ['Kurang', short],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2">
            <dt className="text-ink-2">{label}</dt>
            <dd className={value === short && label === 'Kurang' ? 'font-bold text-out' : 'font-semibold text-ink'}>
              {formatRupiah(value)}
            </dd>
          </div>
        ))}
      </dl>

      {sources.length > 0 ? (
        <div className="space-y-2.5">
          <label htmlFor={`${id}-sumber`} className="block text-[15px] text-ink-2">
            Ambil kekurangannya dari akun lain. Transfernya dicatat otomatis.
          </label>
          <select id={`${id}-sumber`} value={from} onChange={(e) => setFrom(e.target.value)} className={fieldClass}>
            {sources.map((s) => (
              <option key={s.account.id} value={s.account.id}>
                {s.account.name} ({formatRupiah(s.balance)})
              </option>
            ))}
          </select>
          <button type="button" onClick={() => onAnswer({ from })} className={`${btnPrimary} w-full whitespace-normal`}>
            Ambil {formatRupiah(short)} dari {sources.find((s) => s.account.id === from)?.account.name}
          </button>
        </div>
      ) : (
        <p className="text-[15px] text-ink-2">Belum ada akun lain yang saldonya cukup untuk menutup kekurangannya.</p>
      )}
      <div className="space-y-2">
        <button type="button" onClick={() => onAnswer('debt')} className={`${btnSecondary} w-full whitespace-normal`}>
          Hitung sebagai utang
        </button>
        <p className="text-sm text-ink-3">
          Saldo {account.name} menjadi {formatRupiah(balance - amount)} dan masuk ke daftar utang sampai saldonya terisi lagi.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <button type="button" onClick={() => onAnswer('fix')} className={linkButton}>
          Saldo {account.name} keliru, betulkan
        </button>
        <button type="button" onClick={() => onAnswer(null)} className={btnQuiet}>
          Kembali
        </button>
      </div>
    </Sheet>
  );
}
