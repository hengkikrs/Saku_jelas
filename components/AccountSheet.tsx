'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { ACCOUNT_KINDS, type AccountInput } from '@/lib/accounts';
import { BLUEPRINT_LIMITS, type AccountItem, type AccountKind } from '@/lib/types';
import { Sheet } from './Sheet';
import { AccountIcon, IconButton, Segmented, btnPrimary, btnQuiet, fieldClass, labelClass } from './ui';

const KINDS = (Object.keys(ACCOUNT_KINDS) as AccountKind[]).map((id) => ({ id, label: ACCOUNT_KINDS[id].label }));

/** Form tambah atau ubah akun. `balance` adalah saldo akun itu sekarang. */
export function AccountSheet({
  account,
  balance,
  onSave,
  onClose,
}: {
  account: AccountItem | null;
  balance: number;
  onSave: (input: AccountInput) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<AccountKind>(account?.kind ?? 'bank');
  const [name, setName] = useState(account?.name ?? '');
  // Saldo minus tetap bisa dibetulkan: tanda minusnya hanya hilang bila nominalnya diketik ulang
  const [amount, setAmount] = useState(account ? String(balance) : '');
  const [holder, setHolder] = useState(account?.holder ?? '');
  const [number, setNumber] = useState(account?.number ?? '');
  const title = account ? `Ubah ${account.name}` : 'Tambah akun';
  const cash = kind === 'cash';

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      kind,
      name: name.trim(),
      balance: Number(amount || 0),
      holder: cash ? '' : holder.trim(),
      number: cash ? '' : number.trim(),
    });
    onClose();
  };

  return (
    <Sheet label={title} onClose={onClose} className="max-w-lg">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b-2 border-line bg-surface px-6 py-4">
        <AccountIcon kind={kind} />
        <h3 className="min-w-0 flex-1 truncate text-xl font-semibold text-ink">{title}</h3>
        <IconButton aria-label="Tutup form akun" onClick={onClose} className="-mr-2">
          <X className="h-5 w-5" />
        </IconButton>
      </div>
      <form onSubmit={submit} className="space-y-4 p-6">
        <Segmented label="Jenis akun" value={kind} onChange={setKind} options={KINDS} />

        <div>
          <label htmlFor="account-name" className={labelClass}>
            Nama akun
          </label>
          <input
            id="account-name"
            value={name}
            maxLength={BLUEPRINT_LIMITS.accountNameMax}
            onChange={(e) => setName(e.target.value)}
            placeholder={`Misal: ${ACCOUNT_KINDS[kind].suggestions[0]}`}
            className={fieldClass}
            required
          />
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Saran nama akun">
            {ACCOUNT_KINDS[kind].suggestions.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={name === s}
                onClick={() => setName(s)}
                className={`rounded-full border-2 px-2.5 py-0.5 text-sm transition-colors ${
                  name === s ? 'border-sage-edge bg-sage text-on-tint' : 'border-line-strong text-ink-2 hover:bg-sunken'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="account-balance" className={labelClass}>
            Nominal sekarang (Rp)
          </label>
          <input
            id="account-balance"
            type="text"
            inputMode="numeric"
            value={amount === '' ? '' : Number(amount).toLocaleString('id-ID')}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, '').slice(0, 12))}
            placeholder="0"
            className={`${fieldClass} font-semibold tabular-nums`}
          />
          <p className="mt-1.5 text-xs text-ink-3">
            Isi saldo yang terlihat di {cash ? 'dompet' : 'aplikasi'} Anda hari ini. Setelah itu saldonya bergerak sendiri
            tiap Anda mencatat.
          </p>
        </div>

        {!cash && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="account-holder" className={labelClass}>
                Nama rekening (opsional)
              </label>
              <input
                id="account-holder"
                value={holder}
                maxLength={BLUEPRINT_LIMITS.accountNameMax}
                onChange={(e) => setHolder(e.target.value)}
                placeholder="Nama pemilik"
                autoComplete="off"
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="account-number" className={labelClass}>
                {kind === 'ewallet' ? 'Nomor ponsel (opsional)' : 'Nomor rekening (opsional)'}
              </label>
              <input
                id="account-number"
                value={number}
                inputMode="numeric"
                maxLength={BLUEPRINT_LIMITS.accountNumberMax}
                onChange={(e) => setNumber(e.target.value.replace(/[^\d\s+-]/g, ''))}
                placeholder={kind === 'ewallet' ? '0812 3456 7890' : '1234 5678 90'}
                autoComplete="off"
                className={`${fieldClass} tabular-nums`}
              />
            </div>
          </div>
        )}

        <div className="flex justify-end gap-3 border-t border-line pt-4">
          <button type="button" onClick={onClose} className={btnQuiet}>
            Batal
          </button>
          <button type="submit" className={btnPrimary}>
            {account ? 'Simpan perubahan' : 'Simpan akun'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
