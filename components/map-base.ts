import {
  Map as MapLibre,
  NavigationControl,
  AttributionControl,
  setWorkerUrl,
  type MapOptions,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { buildMapStyle, drawMapImage } from '@/lib/map-style';

setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);

const LOCALE = {
  'NavigationControl.ZoomIn': 'Perbesar',
  'NavigationControl.ZoomOut': 'Perkecil',
  'NavigationControl.ResetBearing': 'Hadapkan ke utara',
  'AttributionControl.ToggleAttribution': 'Sumber data peta',
  'CooperativeGesturesHandler.WindowsHelpText': 'Tekan Ctrl sambil menggulir untuk memperbesar',
  'CooperativeGesturesHandler.MacHelpText': 'Tekan ⌘ sambil menggulir untuk memperbesar',
  'CooperativeGesturesHandler.MobileHelpText': 'Pakai dua jari untuk menggeser peta',
};

export function createMap(
  container: HTMLElement,
  dark: boolean,
  options: Omit<MapOptions, 'container' | 'style'>,
  spending?: GeoJSON.FeatureCollection
): MapLibre {
  const map = new MapLibre({
    container,
    style: buildMapStyle(dark, spending),
    attributionControl: false,
    locale: LOCALE,
    maxZoom: 18,
    ...options,
  });
  // Sumber datanya (OpenStreetMap, OpenMapTiles, OpenFreeMap) ikut dari ubin peta
  map.addControl(new AttributionControl({ compact: true }), 'bottom-left');
  map.addControl(new NavigationControl({ visualizePitch: false, showCompass: false }), 'top-right');
  let removed = false;
  map.once('remove', () => {
    removed = true;
  });
  map.setMissingStyleImageResolver(async (id: string) => {
    const image = await drawMapImage(id).catch(() => null);
    if (image && !removed && !map.hasImage(id)) map.addImage(id, image, { pixelRatio: 2 });
  });
  return map;
}
