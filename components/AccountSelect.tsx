'use client';

import React from 'react';
import { accountBalances, pocketBalances, pocketRef } from '@/lib/accounts';
import { formatRupiah, getTodayDateStr } from '@/lib/finance-utils';
import { useStore } from './StoreProvider';
import { fieldClass, labelClass } from './ui';

/** Pilihan akun beserta saldonya sekarang. Dengan `pockets`, kantong tabungan ikut bisa dipilih. */
export function AccountSelect({
  id,
  label,
  value,
  onChange,
  disabled,
  pockets = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  pockets?: boolean;
}) {
  const { wealth, transactions, goals } = useStore();
  const today = getTodayDateStr();
  const balances = accountBalances(wealth, transactions, today);
  const inside = pocketBalances(wealth.transfers, today);
  const accounts = wealth.accounts.map((a) => (
    <option key={a.id} value={a.id}>
      {a.name} ({formatRupiah(balances.get(a.id) ?? 0)})
    </option>
  ));
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={fieldClass}>
        {pockets && goals.length > 0 ? (
          <>
            <optgroup label="Akun">{accounts}</optgroup>
            <optgroup label="Kantong tabungan">
              {goals.map((g) => (
                <option key={g.id} value={pocketRef(g.id)}>
                  {g.name} ({formatRupiah(inside.get(g.id) ?? 0)})
                </option>
              ))}
            </optgroup>
          </>
        ) : (
          accounts
        )}
      </select>
    </div>
  );
}
