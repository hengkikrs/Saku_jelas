'use client';

import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { LngLatBounds, Marker, type GeoJSONSource, type Map as MapLibre } from 'maplibre-gl';
import { Crosshair, Loader2, Maximize2 } from 'lucide-react';
import { formatRupiah } from '@/lib/finance-utils';
import { nearbyPlaces, type GeoPoint, type MapPlace, type MapZone } from '@/lib/geo';
import { locateDevice } from '@/lib/geolocate';
import { buildMapStyle } from '@/lib/map-style';
import { createMap } from './map-base';
import { categoryStyle } from './ui';
import { useIsDark } from './use-dark';

export type SpendingMapMode = 'heat' | 'marker';

export interface SpendingMapHandle {
  flyTo: (point: GeoPoint, zoom?: number) => void;
}

interface SpendingMapProps {
  ref?: React.Ref<SpendingMapHandle>;
  places: MapPlace[];
  zones: MapZone[];
  mode: SpendingMapMode;
  selectedKey: string | null;
  onSelect: (selection: { key: string; label: string; txIds: string[] }) => void;
}

const floatButton =
  'inline-flex items-center gap-1.5 rounded-xl border-2 border-edge bg-surface px-3 py-1.5 font-display text-sm text-ink shadow-btn hover:bg-sunken disabled:opacity-60';

function fit(map: MapLibre, places: MapPlace[], animate = true) {
  if (places.length === 0) return;
  const bounds = new LngLatBounds();
  for (const p of places) bounds.extend([p.lng, p.lat]);
  map.fitBounds(bounds, {
    padding: { top: 90, right: 70, bottom: 90, left: 70 },
    maxZoom: 14.6,
    duration: animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 900 : 0,
  });
}

export default function SpendingMap({ ref, places, zones, mode, selectedKey, onSelect }: SpendingMapProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const meRef = useRef<Marker | null>(null);
  const [failed, setFailed] = useState(false);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const dark = useIsDark();

  const spending = useMemo<GeoJSON.FeatureCollection>(() => {
    const max = places[0]?.amount ?? 1;
    return {
      type: 'FeatureCollection',
      features: places.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
        // Akar kuadrat supaya sewa bulanan tidak menenggelamkan jajan harian
        properties: { weight: 0.25 + 0.75 * Math.sqrt(p.amount / max) },
      })),
    };
  }, [places]);

  // Nilai terbaru untuk efek yang hanya berjalan sekali
  const latest = useRef({ dark, spending, places, zones });
  useEffect(() => {
    latest.current = { dark, spending, places, zones };
  });

  useEffect(() => {
    if (!boxRef.current) return;
    const init = latest.current;
    let map: MapLibre;
    try {
      map = createMap(
        boxRef.current,
        init.dark,
        { center: [106.82, -6.21], zoom: 11, pitch: 42, bearing: -14, maxPitch: 60 },
        init.spending
      );
    } catch {
      // WebGL tidak tersedia: daftar tempat di samping tetap bisa dipakai
      queueMicrotask(() => setFailed(true));
      return;
    }
    mapRef.current = map;
    // Roda tetikus baru memperbesar peta setelah peta diklik, agar halaman tetap bisa digulir
    map.scrollZoom.disable();
    const canvas = map.getCanvasContainer();
    const enable = () => map.scrollZoom.enable();
    const disable = () => map.scrollZoom.disable();
    canvas.addEventListener('pointerdown', enable);
    canvas.addEventListener('mouseleave', disable);
    return () => {
      canvas.removeEventListener('pointerdown', enable);
      canvas.removeEventListener('mouseleave', disable);
      meRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  // Warna peta mengikuti mode gelap
  const styledDark = useRef<boolean | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (styledDark.current !== null && styledDark.current !== dark) {
      map.setStyle(buildMapStyle(dark, latest.current.spending));
    }
    styledDark.current = dark;
  }, [dark]);

  // Data baru: perbarui lapisan panas dan arahkan ke kota dengan pengeluaran terbesar
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => (map.getSource('spending') as GeoJSONSource | undefined)?.setData(spending);
    if (map.isStyleLoaded()) apply();
    else void map.once('load', apply);
    fit(map, nearbyPlaces(latest.current.places, latest.current.zones[0], 9), false);
  }, [spending]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => map.setLayoutProperty('heat', 'visibility', mode === 'heat' ? 'visible' : 'none');
    if (map.getLayer('heat')) apply();
    map.on('styledata', apply);
    return () => {
      map.off('styledata', apply);
    };
  }, [mode]);

  // Penanda: api per zona saat mode panas, kapibara dan kategori saat mode toko
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const make = (key: string, point: GeoPoint, label: string, detail: string, icon: Node, txIds: string[]) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'map-pin';
      el.dataset.selected = String(selectedKey === key);
      el.setAttribute('aria-label', `${label}, ${detail}`);
      const text = document.createElement('span');
      text.className = 'map-pin-text';
      const name = document.createElement('b');
      name.textContent = label;
      const sub = document.createElement('span');
      sub.textContent = detail;
      text.append(name, sub);
      el.append(icon, text);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelect({ key, label, txIds });
      });
      return new Marker({ element: el, anchor: 'top', offset: [0, -20] })
        .setLngLat([point.lng, point.lat])
        .addTo(map);
    };
    const emoji = (value: string, className: string) => {
      const span = document.createElement('span');
      span.className = className;
      span.textContent = value;
      return span;
    };
    const capybara = () => {
      const img = document.createElement('img');
      img.src = '/mascot/kepala.webp';
      img.alt = '';
      img.className = 'map-pin-capy';
      return img;
    };

    const markers =
      mode === 'heat'
        ? zones.map((z) =>
            make(`zone:${z.name}`, z, z.name, `${formatRupiah(z.amount, true)}, ${z.count}x`, emoji('🔥', 'map-pin-fire'), z.txIds)
          )
        : places.map((p, i) =>
            make(`place:${p.key}`, p, p.merchant, `${formatRupiah(p.amount, true)}, ${p.count}x${p.approx ? ', perkiraan' : ''}`, i === 0 ? capybara() : emoji(categoryStyle(p.category).emoji, 'map-pin-badge'), p.txIds)
          );

    // Penanda sudah urut dari yang terbesar: teks yang menabrak penanda lebih besar disembunyikan
    const declutter = () => {
      const taken: DOMRect[] = [];
      const hits = (box: DOMRect) =>
        taken.some((t) => box.left < t.right && box.right > t.left && box.top < t.bottom && box.bottom > t.top);
      for (const m of markers) {
        const el = m.getElement();
        el.dataset.view = 'full';
        const chosen = el.dataset.selected === 'true';
        if (!chosen && hits(el.getBoundingClientRect())) {
          el.dataset.view = 'icon';
          // Api kecil yang menumpuk di api besar baru muncul saat peta diperbesar
          if (mode === 'heat' && hits(el.getBoundingClientRect())) el.dataset.view = 'none';
        }
        if (el.dataset.view !== 'none') taken.push(el.getBoundingClientRect());
      }
    };
    markers.forEach((m, i) => {
      m.getElement().style.zIndex = String(markers.length - i);
    });
    const frame = requestAnimationFrame(declutter);
    map.on('moveend', declutter);
    return () => {
      cancelAnimationFrame(frame);
      map.off('moveend', declutter);
      for (const m of markers) m.remove();
    };
  }, [mode, places, zones, selectedKey, onSelect]);

  const flyTo = (point: GeoPoint, zoom = 15.2) => {
    const map = mapRef.current;
    if (!map) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.easeTo({ center: [point.lng, point.lat], zoom: Math.max(map.getZoom(), zoom), duration: still ? 0 : 900 });
  };
  useImperativeHandle(ref, () => ({ flyTo }));

  const showMe = async () => {
    setLocating(true);
    setNotice(null);
    const result = await locateDevice();
    setLocating(false);
    if ('error' in result) {
      setNotice(result.error);
      return;
    }
    const map = mapRef.current;
    if (!map) return;
    if (!meRef.current) {
      const dot = document.createElement('span');
      dot.className = 'map-me';
      meRef.current = new Marker({ element: dot }).setLngLat([result.lng, result.lat]).addTo(map);
    } else {
      meRef.current.setLngLat([result.lng, result.lat]);
    }
    flyTo(result);
  };

  if (failed) {
    return (
      <div className="flex h-full items-center justify-center bg-sunken p-8 text-center text-sm text-ink-2">
        Browser ini belum bisa menampilkan peta. Daftar tempat tetap bisa Anda pakai.
      </div>
    );
  }

  return (
    <div className="relative h-full">
      <div ref={boxRef} className="isolate h-full w-full" role="region" aria-label="Peta pengeluaran, data OpenStreetMap" />
      <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-2 pr-16">
        <button type="button" onClick={() => void showMe()} disabled={locating} className={floatButton}>
          {locating ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Crosshair className="h-4 w-4" aria-hidden="true" />
          )}
          Lokasi saya
        </button>
        <button type="button" onClick={() => mapRef.current && fit(mapRef.current, places)} className={floatButton}>
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
          Semua kota
        </button>
      </div>
      {notice && (
        <p role="alert" className="absolute top-16 z-10 right-3 left-3 rounded-xl border-2 border-warn/40 bg-warn-soft px-3 py-2 text-sm text-warn">
          {notice}
        </p>
      )}
    </div>
  );
}
