'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Crosshair, Loader2, Map as MapIcon, X } from 'lucide-react';
import { describePoint, distanceKm, type GeoPoint, type PlaceName } from '@/lib/geo';
import { lastPoint, locateDevice, rememberPoint } from '@/lib/geolocate';
import {
  findMapsUrl,
  formatLatLng,
  isShortMapsLink,
  parseLatLng,
  readMapsUrl,
  searchAddress,
  type Precision,
} from '@/lib/maps-link';
import { placeFromAddress, placeLabel, type PlaceHit } from '@/lib/place-search';
import { BLUEPRINT_LIMITS } from '@/lib/types';
import { Ikon } from './Ikon';
import { lazyPart } from './lazy';
import { PlaceSearch } from './PlaceSearch';
import { IconButton, fieldClass, labelClass, linkButton } from './ui';

const MapPicker = lazyPart(() => import('./MapPicker'), {
  waiting: <div className="h-44 animate-pulse bg-sunken-strong" />,
  failed: <p className="p-3 text-sm text-ink-3">Peta gagal dimuat. Titiknya tetap bisa diisi lewat kolom di bawah.</p>,
});

/** Tautan yang dibagikan dari aplikasi Google Maps di HP hanya berisi nama dan alamat. */
const FOUND_BY_NAME: Record<Precision, string> = {
  place: 'Tautan ini tidak memuat titiknya, jadi dicari dari nama tempatnya. Periksa di peta, geser penandanya bila kurang pas.',
  street: 'Tautan ini tidak memuat titiknya, dan yang ditemukan baru jalannya. Geser penandanya ke tempat yang tepat.',
  area: 'Tautan ini tidak memuat titiknya, dan yang ditemukan baru wilayahnya. Geser penandanya ke tempat yang tepat.',
};
const TYPE_NAME = 'Ketik nama tempatnya saja, lalu pilih dari saran.';
/** Penanda yang digeser sedikit masih menunjuk tempat yang sama. */
const SAME_PLACE_KM = 0.3;

/** Tautan pendek dibuka lewat server sendiri karena browser tidak boleh membaca tujuan pengalihannya. */
async function openShortLink(url: URL, signal: AbortSignal): Promise<URL | null> {
  try {
    const res = await fetch('/api/peta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: url.href }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    });
    const answer = (await res.json()) as { url?: string };
    return res.ok && answer.url ? new URL(answer.url) : null;
  } catch {
    return null;
  }
}

interface LocationFieldProps {
  point: GeoPoint | null;
  onPointChange: (point: GeoPoint | null) => void;
  /** Nama tempat dari titiknya. `chosen` berarti pengguna memilih tempat ini, jadi isian lama diganti. */
  onPlace: (place: PlaceName, chosen: boolean) => void;
  name: string;
  onNameChange: (name: string) => void;
  onNameLeave: () => void;
  /** Namanya diisi dari peta, bukan diketik */
  nameAutomatic: boolean;
  /** Tempat yang pernah dicatat pengguna */
  own: PlaceHit[];
  /** Langsung membaca GPS saat form dibuka */
  auto?: boolean;
}

export function LocationField({
  point,
  onPointChange,
  onPlace,
  name: placeName,
  onNameChange,
  onNameLeave,
  nameAutomatic,
  own,
  auto = false,
}: LocationFieldProps) {
  const id = useId();
  const [status, setStatus] = useState<'idle' | 'locating' | 'naming' | 'opening'>(auto ? 'locating' : 'idle');
  const [linkError, setLinkError] = useState<string | null>(null);
  /** Teks yang sedang diketik; null berarti kolomnya mengikuti titik di peta */
  const [coords, setCoords] = useState<string | null>(null);
  /** Kesalahan tulis baru ditunjukkan setelah kolomnya ditinggalkan */
  const [coordsLeft, setCoordsLeft] = useState(false);
  const coordsRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  /** Bertambah tiap kali peta harus bergeser ke titiknya */
  const [focus, setFocus] = useState(0);
  const picked = useRef<GeoPoint | null>(null);
  const request = useRef<AbortController | null>(null);
  const callbacks = useRef({ onPointChange, onPlace });
  useEffect(() => {
    callbacks.current = { onPointChange, onPlace };
  });

  /** `name` dari Google Maps dipakai menggantikan nama jalan di OpenStreetMap. */
  const choose = useCallback(async (next: GeoPoint, note: string, name = '') => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setCoords(null);
    setLinkError(null);
    callbacks.current.onPointChange(next);
    rememberPoint(next);
    if (picked.current && distanceKm(picked.current, next) < SAME_PLACE_KM) {
      setMessage('Titik digeser, nama tempatnya tetap.');
      return setStatus('idle');
    }
    picked.current = null;
    setMessage(note);
    setStatus('naming');
    const place = await describePoint(next, controller.signal);
    if (controller.signal.aborted) return;
    if (place || name) callbacks.current.onPlace({ label: name || place!.label, region: place?.region ?? '' }, Boolean(name));
    if (!place) setMessage('Titiknya tersimpan, tetapi nama tempatnya belum terbaca. Ketik wilayahnya di bawah.');
    setStatus('idle');
  }, []);

  /** Saran sudah membawa titik dan wilayahnya, jadi peta bergeser tanpa menunggu apa pun. */
  const choosePlace = (hit: PlaceHit) => {
    request.current?.abort();
    picked.current = hit.point;
    setCoords(null);
    setLinkError(null);
    setStatus('idle');
    onPointChange(hit.point);
    rememberPoint(hit.point);
    onPlace({ label: placeLabel(hit), region: hit.region }, true);
    setMessage('Peta sudah di tempat ini. Geser penandanya bila kurang pas.');
    setFocus((n) => n + 1);
  };

  /** Koordinat atau tautan Google Maps yang ditempel tetap dimengerti. */
  const openLink = async (text: string) => {
    const typed = parseLatLng(text);
    if (typed) {
      setLinkError(null);
      return choose(typed, 'Titik dari koordinat yang Anda isi.');
    }
    let url = findMapsUrl(text);
    if (!url) return;

    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setLinkError(null);
    setStatus('opening');
    const stop = (problem: string) => {
      setStatus('idle');
      setLinkError(problem);
    };
    if (isShortMapsLink(url)) {
      url = await openShortLink(url, signal);
      if (signal.aborted) return;
      if (!url) return stop(`Tautan ini tidak bisa dibuka. Coba lagi. ${TYPE_NAME}`);
    }
    const place = readMapsUrl(url);
    if (!place) return stop(`Tautan ini tidak menunjuk satu tempat. ${TYPE_NAME}`);
    const name = place.address.length <= BLUEPRINT_LIMITS.locationMax ? place.address : place.name;
    if (place.point) {
      return choose(place.point, `Titik dari Google Maps${place.name ? `: ${place.name}` : ''}.`, name);
    }
    const listed = await placeFromAddress(place.address, point ?? lastPoint()).catch(() => null);
    const found = listed ? { point: listed.point, precision: 'place' as const } : await searchAddress(place.address, signal);
    if (signal.aborted) return;
    if (!found) {
      if (name) callbacks.current.onPlace({ label: name, region: '' }, true);
      return stop(`Tautan ini hanya memuat nama tempatnya, dan letaknya tidak ditemukan. Titik di peta belum berubah. ${TYPE_NAME}`);
    }
    return choose(found.point, FOUND_BY_NAME[found.precision], name);
  };

  const clear = () => {
    request.current?.abort();
    picked.current = null;
    setStatus('idle');
    setMapOpen(false);
    setMessage(null);
    setCoords(null);
    onPointChange(null);
  };

  const readCoords = (text: string) => {
    if (!text.trim()) return point ? clear() : setCoords(null);
    const next = parseLatLng(text);
    if (next) return void choose(next, 'Titik dari koordinat yang Anda isi.');
    if (findMapsUrl(text)) {
      setCoords(null);
      return void openLink(text);
    }
    setCoords(text);
  };

  const readGps = useCallback(async () => {
    // GPS bisa butuh belasan detik; titik yang dipilih sementara itu tidak boleh tertimpa
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const result = await locateDevice();
    if (controller.signal.aborted) return;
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
  const coordsWrong = coords !== null && coords.trim() !== '' && !parseLatLng(coords);
  // Form tidak boleh tersimpan dengan koordinat yang salah tulis tanpa pengguna menyadarinya
  useEffect(() => {
    coordsRef.current?.setCustomValidity(coordsWrong ? 'Tulis seperti -6.91457, 107.60900' : '');
  }, [coordsWrong]);
  const showMap = mapOpen || point !== null;

  return (
    <>
      <PlaceSearch
        value={placeName}
        onChange={(next) => {
          setLinkError(null);
          onNameChange(next);
        }}
        onChoose={choosePlace}
        onPasteText={(text) => {
          if (!parseLatLng(text) && !findMapsUrl(text)) return false;
          void openLink(text);
          return true;
        }}
        onLeave={onNameLeave}
        automatic={nameAutomatic}
        near={point ?? lastPoint()}
        own={own}
        error={linkError}
      />
      <div className="overflow-hidden rounded-xl border-2 border-line-strong bg-sunken/60">
        <div className="flex items-start gap-2.5 px-3.5 py-2.5">
          <Ikon name="pin" className="-ml-1 h-10 w-10" />
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className="text-sm font-bold text-ink">
              {locating
                ? 'Membaca lokasi HP...'
                : status === 'opening'
                  ? 'Membuka tautan Google Maps...'
                  : point
                    ? 'Titik lokasi tersimpan'
                    : 'Belum ada titik lokasi'}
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
              onClick={clear}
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
              focus={focus}
              onPick={(next) => void choose(next, 'Titik dipilih di peta.')}
            />
          </div>
        )}
      </div>
        <div>
          <label htmlFor={`${id}-latlong`} className={labelClass}>
            Lat, long (opsional)
          </label>
          <input
            id={`${id}-latlong`}
            ref={coordsRef}
            data-field="latlong"
            type="text"
            autoComplete="off"
            value={coords ?? (point ? formatLatLng(point) : '')}
            onChange={(e) => {
              setCoords(e.target.value);
              setCoordsLeft(false);
            }}
            onPaste={(e) => {
              const text = e.clipboardData.getData('text');
              if (!parseLatLng(text) && !findMapsUrl(text)) return;
              e.preventDefault();
              readCoords(text);
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              setCoordsLeft(true);
              if (coords !== null) readCoords(coords);
            }}
            onBlur={() => {
              setCoordsLeft(true);
              if (coords !== null) readCoords(coords);
            }}
            placeholder="-6.91457, 107.60900"
            aria-invalid={coordsLeft && coordsWrong}
            aria-describedby={coordsLeft && coordsWrong ? `${id}-latlong-salah` : undefined}
            className={fieldClass}
          />
          {coordsLeft && coordsWrong && (
            <p id={`${id}-latlong-salah`} role="alert" className="mt-1.5 text-sm text-out">
              Koordinatnya belum terbaca. Tulis seperti -6.91457, 107.60900, atau kosongkan.
            </p>
          )}
        </div>
    </>
  );
}
