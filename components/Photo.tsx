'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import { photoUrl, shrinkPhoto } from '@/lib/photos';
import { cn } from '@/lib/utils';
import { Sheet } from './Sheet';
import { useStore } from './StoreProvider';
import { IconButton, btnSecondary, labelClass } from './ui';

/** URL foto sebuah transaksi, atau null bila tidak ada. */
export function usePhotoUrl(id: string | undefined): string | null {
  const { photos } = useStore();
  const version = id ? photos[id] : undefined;
  const [loaded, setLoaded] = useState<{ key: string; url: string | null } | null>(null);
  const key = `${id}:${version}`;
  useEffect(() => {
    if (!id || version === undefined) return;
    let active = true;
    void photoUrl(id).then((url) => active && setLoaded({ key: `${id}:${version}`, url }));
    return () => {
      active = false;
    };
  }, [id, version]);
  return version !== undefined && loaded?.key === key ? loaded.url : null;
}

function Lightbox({ url, alt, onClose }: { url: string; alt: string; onClose: () => void }) {
  return (
    <Sheet label={alt} onClose={onClose} overlayClassName="z-[70] items-center p-4" className="w-auto max-w-3xl rounded-2xl">
      {/* eslint-disable-next-line @next/next/no-img-element -- foto pengguna dari perangkat (blob:) */}
      <img src={url} alt={alt} className="max-h-[84dvh] w-auto object-contain" />
      <IconButton
        aria-label="Tutup foto"
        onClick={onClose}
        className="absolute top-2 right-2 border-2 border-edge bg-surface text-ink"
      >
        <X className="h-5 w-5" />
      </IconButton>
    </Sheet>
  );
}

/** Foto kecil di daftar atau rincian; diketuk untuk membesarkan. Tidak tampil bila tidak ada foto. */
export function TransactionPhoto({ id, merchant, className }: { id: string; merchant: string; className?: string }) {
  const url = usePhotoUrl(id);
  const [open, setOpen] = useState(false);
  if (!url) return null;
  const alt = `Foto transaksi ${merchant}`;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Perbesar foto ${merchant}`}
        className={cn('shrink-0 overflow-hidden rounded-lg border-2 border-line-strong bg-sunken', className ?? 'h-10 w-10')}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- foto pengguna dari perangkat (blob:) */}
        <img src={url} alt="" className="h-full w-full object-cover" />
      </button>
      {open && <Lightbox url={url} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}

interface PhotoFieldProps {
  /** undefined: tidak diubah, null: dihapus, Blob: foto baru */
  value: Blob | null | undefined;
  onChange: (photo: Blob | null) => void;
  /** Transaksi yang sedang diubah, untuk menampilkan foto lamanya */
  transactionId?: string;
}

export function PhotoField({ value, onChange, transactionId }: PhotoFieldProps) {
  const saved = usePhotoUrl(transactionId);
  const [preview, setPreview] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview.url)), [preview]);

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await shrinkPhoto(file);
      setPreview({ blob, url: URL.createObjectURL(blob) });
      onChange(blob);
    } catch {
      setError('Foto itu tidak bisa dibuka. Coba foto lain berformat JPG atau PNG.');
    } finally {
      setBusy(false);
    }
  };

  const url = value === undefined ? saved : value ? (preview?.blob === value ? preview.url : null) : null;

  return (
    <div>
      <p className={labelClass}>Foto (opsional)</p>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void pick(e)} aria-label="Ambil foto transaksi" />
      <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={(e) => void pick(e)} aria-label="Pilih foto transaksi dari galeri" />
      <div className="flex items-center gap-3 rounded-xl border-2 border-line-strong bg-sunken/60 p-3">
        {url && (
          <button
            type="button"
            onClick={() => setZoom(true)}
            aria-label="Perbesar foto"
            className="h-24 w-24 shrink-0 overflow-hidden rounded-lg border-2 border-line-strong bg-surface"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- foto pengguna dari perangkat (blob:) */}
            <img src={url} alt="Foto yang dipilih" className="h-full w-full object-cover" />
          </button>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => cameraRef.current?.click()} className={`${btnSecondary} px-3 py-1.5`}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Camera className="h-4 w-4" aria-hidden="true" />}
              {url ? 'Foto ulang' : 'Ambil foto'}
            </button>
            <button type="button" disabled={busy} onClick={() => galleryRef.current?.click()} className={`${btnSecondary} px-3 py-1.5`}>
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              Galeri
            </button>
            {url && (
              <IconButton tone="danger" aria-label="Hapus foto" title="Hapus foto" onClick={() => onChange(null)}>
                <Trash2 className="h-4 w-4" />
              </IconButton>
            )}
          </div>
          <p className={cn('text-xs', error ? 'text-out' : 'text-ink-3')} role={error ? 'alert' : undefined}>
            {error ?? 'Foto tersimpan di perangkat ini dan muncul di daftar transaksi.'}
          </p>
        </div>
      </div>
      {zoom && url && <Lightbox url={url} alt="Foto yang dipilih" onClose={() => setZoom(false)} />}
    </div>
  );
}
