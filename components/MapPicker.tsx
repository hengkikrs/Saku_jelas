'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Marker, type Map as MapLibre } from 'maplibre-gl';
import { useCapy, type Capy } from '@/lib/capy';
import type { GeoPoint } from '@/lib/geo';
import { createMap } from './map-base';
import { ikonSrc } from './Ikon';
import { useIsDark } from './use-dark';

/** Peta kecil di form: ketuk atau geser penanda untuk membetulkan titik. */
export default function MapPicker({
  point,
  fallback,
  onPick,
}: {
  point: GeoPoint | null;
  fallback: GeoPoint;
  onPick: (point: GeoPoint) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const [failed, setFailed] = useState(false);
  const dark = useIsDark();
  const capyRef = useRef<Capy>(useCapy() ?? 'l');
  const pickRef = useRef(onPick);
  const startRef = useRef({ point: point ?? fallback, dark });
  useEffect(() => {
    pickRef.current = onPick;
  });

  useEffect(() => {
    if (!boxRef.current) return;
    const { point: start, dark: startDark } = startRef.current;
    let map: MapLibre;
    try {
      map = createMap(boxRef.current, startDark, {
        center: [start.lng, start.lat],
        zoom: 15.5,
        pitch: 35,
        cooperativeGestures: true,
      });
    } catch {
      queueMicrotask(() => setFailed(true));
      return;
    }
    mapRef.current = map;
    map.on('click', (e) => pickRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    return () => {
      markerRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!point) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (!markerRef.current) {
      const el = document.createElement('img');
      el.className = 'map-drop';
      el.src = ikonSrc('pin', capyRef.current);
      el.alt = '';
      el.draggable = false;
      const marker = new Marker({ element: el, anchor: 'bottom', draggable: true });
      marker.on('dragend', () => {
        const at = marker.getLngLat();
        pickRef.current({ lat: at.lat, lng: at.lng });
      });
      markerRef.current = marker;
    }
    markerRef.current.setLngLat([point.lng, point.lat]).addTo(map);
    if (!map.getBounds().contains([point.lng, point.lat])) map.jumpTo({ center: [point.lng, point.lat] });
  }, [point]);

  if (failed) {
    return <p className="p-3 text-sm text-ink-3">Peta tidak tersedia di browser ini.</p>;
  }
  return <div ref={boxRef} className="h-44 w-full" role="application" aria-label="Pilih titik lokasi di peta" />;
}
