'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Crosshair, Loader2, Map as MapIcon, X } from 'lucide-react';
import { describePoint, type GeoPoint, type PlaceName } from '@/lib/geo';
import { lastPoint, locateDevice, rememberPoint } from '@/lib/geolocate';
import { Ikon } from './Ikon';
import { IconButton, linkButton } from './ui';

const MapPicker = dynamic(() => import('./MapPicker'), {
  ssr: false,
  loading: () => <div className="h-44 animate-pulse bg-sunken-strong" />,
});

interface LocationFieldProps {
  point: GeoPoint | null;
  onPointChange: (point: GeoPoint | null) => void;
  /** Nama tempat dari OpenStreetMap; pemanggil memutuskan apakah isian lama boleh diganti */
  onPlace: (place: PlaceName) => void;
  /** Langsung membaca GPS saat form dibuka */
  auto?: boolean;
}

export function LocationField({ point, onPointChange, onPlace, auto = false }: LocationFieldProps) {
  const [status, setStatus] = useState<'idle' | 'locating' | 'naming'>(auto ? 'locating' : 'idle');
  const [message, setMessage] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const request = useRef<AbortController | null>(null);
  const callbacks = useRef({ onPointChange, onPlace });
  useEffect(() => {
    callbacks.current = { onPointChange, onPlace };
  });

  const choose = useCallback(async (next: GeoPoint, note: string) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    callbacks.current.onPointChange(next);
    rememberPoint(next);
    setMessage(note);
    setStatus('naming');
    const place = await describePoint(next, controller.signal);
    if (controller.signal.aborted) return;
    if (place) callbacks.current.onPlace(place);
    else setMessage('Titiknya tersimpan, tetapi nama tempatnya belum terbaca. Ketik wilayahnya di bawah.');
    setStatus('idle');
  }, []);

  const readGps = useCallback(async () => {
    const result = await locateDevice();
    if ('error' in result) {
      setStatus('idle');
      setMessage(result.error);
      return;
    }
    await choose(
      { lat: result.lat, lng: result.lng },
      result.accuracy > 150
        ? `Akurasi sekitar ${result.accuracy.toLocaleString('id-ID')} m. Geser penandanya bila kurang pas.`
        : `Dari GPS, akurasi ${result.accuracy} m.`
    );
  }, [choose]);

  const autoRef = useRef(auto);
  useEffect(() => {
    if (!autoRef.current) return;
    autoRef.current = false;
    void readGps();
  }, [readGps]);
  useEffect(() => () => request.current?.abort(), []);

  const locating = status === 'locating';
  const showMap = mapOpen || point !== null;

  return (
    <div className="overflow-hidden rounded-xl border-2 border-line-strong bg-sunken/60">
      <div className="flex items-start gap-2.5 px-3.5 py-2.5">
        <Ikon name="pin" className="-ml-1 h-10 w-10" />
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className="text-sm font-bold text-ink">
            {locating ? 'Membaca lokasi HP...' : point ? 'Titik lokasi tersimpan' : 'Belum ada titik lokasi'}
          </p>
          <p className="text-xs text-ink-3">
            {locating
              ? 'Izinkan akses lokasi bila diminta.'
              : message ?? (point ? 'Ketuk peta untuk memindahkan titik.' : 'Dipakai untuk peta dan nama wilayahnya.')}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
            <button
              type="button"
              disabled={locating}
              onClick={() => {
                setStatus('locating');
                setMessage(null);
                void readGps();
              }}
              className={linkButton}
            >
              {locating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {point ? 'Baca ulang GPS' : 'Pakai lokasi sekarang'}
            </button>
            {!showMap && (
              <button type="button" onClick={() => setMapOpen(true)} className={linkButton}>
                <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Pilih di peta
              </button>
            )}
          </div>
        </div>
        {(point || mapOpen) && (
          <IconButton
            aria-label="Hapus titik lokasi"
            title="Hapus titik lokasi"
            onClick={() => {
              request.current?.abort();
              setStatus('idle');
              setMapOpen(false);
              setMessage(null);
              onPointChange(null);
            }}
            className="-mt-1 -mr-2"
          >
            <X className="h-4 w-4" />
          </IconButton>
        )}
      </div>
      {showMap && (
        <div className="border-t-2 border-line">
          <MapPicker
            point={point}
            fallback={lastPoint()}
            onPick={(next) => void choose(next, 'Titik dipilih di peta.')}
          />
        </div>
      )}
    </div>
  );
}
