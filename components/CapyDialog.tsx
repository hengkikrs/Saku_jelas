'use client';

import React, { useState } from 'react';
import { Check, LogIn } from 'lucide-react';
import { setCapy, type Capy } from '@/lib/capy';
import { cn } from '@/lib/utils';
import { Mascot } from './Mascot';
import { Sheet } from './Sheet';
import { btnPrimary, btnQuiet, btnSecondary } from './ui';

const CHOICES: { id: Capy; label: string; note: string; tint: string }[] = [
  { id: 'l', label: 'Laki-laki', note: 'Kapibara bertopi', tint: 'bg-[#cfdfe8] dark:bg-[#30404a]' },
  { id: 'p', label: 'Perempuan', note: 'Kapibara berpita', tint: 'bg-[#f7dcd8] dark:bg-[#55302a]' },
];

/** Pilihan jenis kelamin saat pertama masuk, dan untuk menggantinya nanti. */
export function CapyDialog({
  current,
  signedIn,
  onSignIn,
  onClose,
}: {
  /** null: belum pernah memilih, jadi ini layar pendaftaran */
  current: Capy | null;
  signedIn: boolean;
  onSignIn: () => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<Capy | null>(current);
  const first = current === null;
  const finish = (signIn: boolean) => {
    if (!choice) return;
    setCapy(choice);
    onClose();
    if (signIn) onSignIn();
  };

  return (
    <Sheet
      label={first ? 'Selamat datang di CuanChill' : 'Ganti kapibara'}
      onClose={first ? undefined : onClose}
      className="max-w-lg p-5 sm:p-7"
    >
      <h2 className="text-center text-2xl font-semibold text-balance text-ink">
        {first ? 'Selamat datang di CuanChill' : 'Ganti kapibara'}
      </h2>
      <p className="mt-1 text-center text-[15px] text-balance text-ink-2">
        Pilih jenis kelamin, kapibaranya akan menyesuaikan.
      </p>

      <div role="radiogroup" aria-label="Jenis kelamin" className="mt-5 grid grid-cols-2 gap-3 sm:gap-4">
        {CHOICES.map(({ id, label, note, tint }) => {
          const active = choice === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setChoice(id)}
              className={cn(
                'relative flex flex-col items-center overflow-hidden rounded-2xl border-2 bg-surface pb-3 text-center transition-[border-color,box-shadow]',
                active ? 'border-brand-ink ring-3 ring-brand-ink/40' : 'border-line-strong hover:border-edge'
              )}
            >
              <span className={cn('mb-2.5 flex w-full justify-center border-b-2 border-line px-2 pt-4 pb-1', tint)}>
                <Mascot pose="santai" capy={id} className="h-36 sm:h-44" />
              </span>
              <span className="font-display text-lg font-medium text-ink">{label}</span>
              <span className="text-sm text-ink-3">{note}</span>
              {active && (
                <span className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-brand text-white">
                  <Check className="h-4 w-4" aria-hidden="true" />
                </span>
              )}
            </button>
          );
        })}
      </div>

      {first && !signedIn ? (
        <div className="mt-5 space-y-2.5">
          <button type="button" disabled={!choice} onClick={() => finish(true)} className={`${btnPrimary} w-full`}>
            <LogIn className="h-4 w-4" aria-hidden="true" />
            Daftar dengan Google
          </button>
          <button type="button" disabled={!choice} onClick={() => finish(false)} className={`${btnSecondary} w-full`}>
            Pakai tanpa akun
          </button>
          <p className="text-center text-xs text-balance text-ink-3">
            {choice
              ? 'Tanpa akun, catatan tersimpan di perangkat ini. Anda bisa masuk kapan saja.'
              : 'Pilih salah satu kapibara dulu untuk melanjutkan.'}
          </p>
        </div>
      ) : (
        <div className="mt-5 flex justify-end gap-3">
          {!first && (
            <button type="button" onClick={onClose} className={btnQuiet}>
              Batal
            </button>
          )}
          <button
            type="button"
            disabled={!choice}
            onClick={() => finish(false)}
            className={cn(btnPrimary, first && 'w-full')}
          >
            {first ? 'Lanjut' : 'Simpan pilihan'}
          </button>
        </div>
      )}
    </Sheet>
  );
}
