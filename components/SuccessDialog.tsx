'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { Plus, Volume2, VolumeX } from 'lucide-react';
import { isMuted, playCheer, primeCheer, setMuted } from '@/lib/cheer';
import { useCapy } from '@/lib/capy';
import { formatRupiah } from '@/lib/finance-utils';
import type { TransactionType } from '@/lib/types';
import { Ikon, type IkonName } from './Ikon';
import { IconButton, btnPrimary, btnSecondary } from './ui';
import { useBackClose } from './use-back-close';

export interface SavedRecord {
  icon: IkonName;
  title: string;
  amount: number;
  type: TransactionType | 'transfer';
  note: string;
}

const AMOUNT: Record<SavedRecord['type'], { sign: string; tone: string }> = {
  income: { sign: '+ ', tone: 'text-in' },
  expense: { sign: '- ', tone: 'text-out' },
  transfer: { sign: '', tone: 'text-ink' },
};

const AUTO_CLOSE_MS = 6000;
const COINS = [6, 17, 29, 41, 55, 67, 79, 91];

interface SuccessDialogProps {
  saved: SavedRecord | null;
  onClose: () => void;
  onAddMore: () => void;
}

export function SuccessDialog({ saved, onClose, onAddMore }: SuccessDialogProps) {
  return (
    <AnimatePresence>
      {saved && <SuccessInner key="berhasil" saved={saved} onClose={onClose} onAddMore={onAddMore} />}
    </AnimatePresence>
  );
}

function SuccessInner({ saved, onClose, onAddMore }: SuccessDialogProps & { saved: SavedRecord }) {
  const [muted, setMutedState] = useState(isMuted);
  const [stay, setStay] = useState(false);
  const okRef = useRef<HTMLButtonElement>(null);
  const capy = useCapy() ?? 'l';
  useBackClose(useIsPresent(), onClose);

  useEffect(() => {
    okRef.current?.focus({ preventScroll: true });
    void playCheer();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    // Menutup sendiri supaya mencatat beruntun tetap cepat, kecuali popup sedang disentuh
    const timer = stay ? 0 : window.setTimeout(onClose, AUTO_CLOSE_MS);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(timer);
    };
  }, [onClose, stay]);

  const toggleSound = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
    if (!next) {
      primeCheer();
      void playCheer();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="berhasil-judul"
      aria-describedby="berhasil-isi"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/60"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.7, y: 30 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92, y: 10, transition: { duration: 0.15 } }}
        transition={{ type: 'spring', stiffness: 380, damping: 22 }}
        onPointerDown={() => setStay(true)}
        className="relative w-full max-w-sm overflow-hidden rounded-3xl border-2 border-cta-edge bg-surface text-center shadow-card"
      >
        <div className="relative bg-cta pt-4">
          <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
            {COINS.map((left, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- WebP kecil yang sudah dioptimalkan
              <img
                key={left}
                src={i % 3 === 2 ? '/stiker/bintang.webp' : '/stiker/koin.webp'}
                alt=""
                className="coin-fall"
                style={{ left: `${left}%`, animationDelay: `${(i * 0.37) % 1.9}s`, width: 24 + (i % 3) * 5 }}
              />
            ))}
          </div>
          <picture>
            <source media="(prefers-reduced-motion: reduce)" srcSet={`/stiker/${capy}/gajian.webp`} />
            <img src={`/stiker/${capy}/gajian-lompat.webp`} alt="Kapibara melompat gembira di antara koin" className="relative mx-auto h-56 w-auto" />
          </picture>
          <IconButton
            aria-label={muted ? 'Nyalakan suara' : 'Matikan suara'}
            title={muted ? 'Nyalakan suara' : 'Matikan suara'}
            onClick={toggleSound}
            className="absolute top-2.5 right-2.5 bg-white/45 text-on-tint hover:bg-white/70 hover:text-on-tint"
          >
            {muted ? <VolumeX className="h-[18px] w-[18px]" /> : <Volume2 className="h-[18px] w-[18px]" />}
          </IconButton>
        </div>
        <div className="border-t-2 border-cta-edge px-5 pt-4 pb-5 sm:px-6">
          <h2 id="berhasil-judul" className="text-[34px] leading-none font-semibold text-ink">
            Yeayyy!
          </h2>
          <div id="berhasil-isi">
            <p className="mt-1.5 font-display text-lg text-ink">Data kamu sudah berhasil dicatat</p>
            <div className="mt-3 flex items-center gap-2.5 rounded-xl bg-sunken px-3 py-2 text-left text-sm text-ink-2">
              <Ikon name={saved.icon} className="h-11 w-11" />
              <p className="min-w-0 flex-1">
              <strong className="text-ink">{saved.title}</strong>{' '}
              <span className={`font-extrabold whitespace-nowrap ${AMOUNT[saved.type].tone}`}>
                {AMOUNT[saved.type].sign}
                {formatRupiah(saved.amount)}
              </span>
              {saved.note && <span className="mt-0.5 block truncate text-xs text-ink-3">{saved.note}</span>}
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button type="button" onClick={onAddMore} className={`${btnSecondary} px-2`}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Catat lagi
            </button>
            <button ref={okRef} type="button" onClick={onClose} className={`${btnPrimary} px-2`}>
              Oke, siap!
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
