'use client';

import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { btnDanger, btnQuiet } from './ui';
import { useBackClose } from './use-back-close';

const stack: symbol[] = [];
export const hasOpenSheet = () => stack.length > 0;

/**
 * Lembar dari bawah di ponsel, kotak di tengah pada layar lebar. Escape dan tombol Kembali menutup yang paling atas saja.
 * Dipasang di <body> supaya tidak terpotong kartu atau form yang membukanya.
 */
export function Sheet({
  label,
  onClose,
  className,
  overlayClassName,
  children,
}: {
  label: string;
  /** Tanpa onClose, lembar hanya hilang lewat tombol di dalamnya */
  onClose?: () => void;
  className?: string;
  overlayClassName?: string;
  children: React.ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useBackClose(onClose !== undefined, () => onClose?.());

  useEffect(() => {
    const me = Symbol('sheet');
    stack.push(me);
    const before = document.activeElement;
    boxRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return;
      if (e.key === 'Escape') closeRef.current?.();
      if (e.key !== 'Tab' || !boxRef.current) return;
      // Tab berputar di dalam lembar
      const items = [...boxRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, select, textarea')];
      if (items.length === 0) return;
      const edge = e.shiftKey ? items[0] : items[items.length - 1];
      const active = document.activeElement;
      if (active === edge || !boxRef.current.contains(active) || (e.shiftKey && active === boxRef.current)) {
        e.preventDefault();
        (e.shiftKey ? items[items.length - 1] : items[0]).focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(me), 1);
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      className={cn('fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4', overlayClassName)}
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <div onClick={onClose} className="fixed inset-0 bg-slate-950/55" />
      <div
        ref={boxRef}
        tabIndex={-1}
        className={cn(
          'relative z-10 max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl border-2 border-edge bg-surface outline-none sm:rounded-2xl',
          className
        )}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

/** Pertanyaan sebelum tindakan yang menghapus sesuatu. */
export function ConfirmSheet({
  title,
  confirmLabel,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Sheet label={title} onClose={onClose} className="space-y-4 p-6">
      <h3 className="text-xl font-semibold text-ink">{title}</h3>
      <div className="space-y-2 text-[15px] leading-relaxed text-ink-2">{children}</div>
      <div className="flex flex-wrap justify-end gap-3 pt-1">
        <button type="button" onClick={onClose} className={btnQuiet}>
          Batal
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            onConfirm();
          }}
          className={btnDanger}
        >
          {confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}

interface Removal {
  title: string;
  body: React.ReactNode;
  run: () => void;
}
let removal: Removal | null = null;
const listeners = new Set<() => void>();
const setRemoval = (next: Removal | null) => {
  removal = next;
  listeners.forEach((tell) => tell());
};

/** Menghapus selalu ditanyakan dulu karena tidak ada tombol urungkan. */
export const askRemoval = (next: Removal) => setRemoval(next);

/** Dipasang sekali di kerangka aplikasi. */
export function RemovalSheet() {
  const ask = useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    () => removal,
    () => null
  );
  return (
    ask && (
      <ConfirmSheet title={ask.title} confirmLabel="Hapus" onConfirm={ask.run} onClose={() => setRemoval(null)}>
        <p>{ask.body}</p>
      </ConfirmSheet>
    )
  );
}
