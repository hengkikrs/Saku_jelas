'use client';

import React from 'react';
import { accountBalances } from '@/lib/accounts';
import { formatRupiah, getTodayDateStr } from '@/lib/finance-utils';
import { useStore } from './StoreProvider';
import { fieldClass, labelClass } from './ui';

/** Pilihan akun beserta saldonya sekarang. */
export function AccountSelect({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const { wealth, transactions } = useStore();
  const balances = accountBalances(wealth, transactions, getTodayDateStr());
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={fieldClass}>
        {wealth.accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name} ({formatRupiah(balances.get(a.id) ?? 0)})
          </option>
        ))}
      </select>
    </div>
  );
}
