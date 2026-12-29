import type { ExpressionSpecification, HeatmapLayerSpecification, StyleSpecification } from 'maplibre-gl';

/**
 * Gaya peta CuanChill di atas data OpenStreetMap (ubin vektor OpenFreeMap):
 * kertas krem, jalan putih bergaris cokelat, sungai biru, dan gedung mungil 3D.
 */
interface MapPalette {
  land: string;
  park: string;
  green: string;
  school: string;
  water: string;
  waterEdge: string;
  road: string;
  roadMajor: string;
  roadEdge: string;
  rail: string;
  text: string;
  textSoft: string;
  halo: string;
  waterText: string;
  buildings: string[];
}

const LIGHT: MapPalette = {
  land: '#f4e4c5',
  park: '#bcd6a2',
  green: '#cfdfb0',
  school: '#f0d3a4',
  water: '#8cc3d8',
  waterEdge: '#5b98b3',
  road: '#fffaf0',
  roadMajor: '#fff1cf',
  roadEdge: '#c9ab80',
  rail: '#a98f74',
  text: '#3a2c20',
  textSoft: '#6b5845',
  halo: '#fff7e6',
  waterText: '#2f6782',
  buildings: ['#efcf9f', '#e0a37d', '#f6e3bd', '#c4d4d6', '#d9b48c'],
};

const DARK: MapPalette = {
  land: '#2b241d',
  park: '#36452f',
  green: '#323c2a',
  school: '#40342a',
  water: '#2a4f62',
  waterEdge: '#3f7189',
  road: '#4b3f33',
  roadMajor: '#64523f',
  roadEdge: '#1b1612',
  rail: '#5c4d3f',
  text: '#f6ead6',
  textSoft: '#cdbb9f',
  halo: '#1d1814',
  waterText: '#a5d3e8',
  buildings: ['#6b5540', '#7d5240', '#5f5342', '#4e5e66', '#665040'],
};

const FONT = ['Noto Sans Bold'];
const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:id'], ['get', 'name'], ['get', 'name:latin']];
const grow = (...stops: number[]): ExpressionSpecification =>
  ['interpolate', ['exponential', 1.5], ['zoom'], ...stops] as unknown as ExpressionSpecification;

/** Gambar di public/ikon/tempat untuk tempat umum dari OpenStreetMap */
const POI_ICON: Record<string, string> = {
  school: 'sekolah',
  college: 'kampus',
  hospital: 'sakit',
  fuel: 'bensin',
  cafe: 'kafe',
  restaurant: 'mie',
  fast_food: 'burger',
  grocery: 'swalayan',
  shop: 'toko',
  bank: 'bank',
  railway: 'kereta',
  park: 'taman',
  cinema: 'bioskop',
  lodging: 'hotel',
};

export const EMPTY_GEOJSON: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export const HEAT_LAYERS = ['heat-income', 'heat-expense'] as const;

const HEAT_RED = [
  'rgba(255,214,150,0)', 'rgba(255,205,140,.35)', 'rgba(250,160,110,.72)',
  'rgba(236,104,76,.86)', 'rgba(212,58,48,.93)', 'rgba(158,24,28,.97)',
];
const HEAT_GREEN = [
  'rgba(208,240,190,0)', 'rgba(196,234,178,.38)', 'rgba(142,209,146,.74)',
  'rgba(82,172,108,.86)', 'rgba(40,128,76,.93)', 'rgba(16,84,48,.97)',
];

function heat(type: 'income' | 'expense', colors: string[]): HeatmapLayerSpecification {
  return {
    id: `heat-${type}`,
    type: 'heatmap',
    source: 'spending',
    filter: ['==', ['get', 'type'], type],
    paint: {
      'heatmap-weight': ['get', 'weight'],
      'heatmap-intensity': grow(6, 1.5, 11, 2, 16, 2.6),
      'heatmap-radius': grow(6, 22, 9, 42, 11, 74, 13, 130, 16, 300),
      'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.85, 16, 0.6],
      'heatmap-color': [
        'interpolate', ['linear'], ['heatmap-density'],
        ...[0, 0.06, 0.2, 0.42, 0.68, 1].flatMap((stop, i) => [stop, colors[i]]),
      ] as unknown as ExpressionSpecification,
    },
  };
}

export function buildMapStyle(dark: boolean, spending?: GeoJSON.FeatureCollection): StyleSpecification {
  const c = dark ? DARK : LIGHT;
  const major = ['motorway', 'trunk', 'primary'];
  const middle = ['secondary', 'tertiary'];
  const minor = ['minor', 'service', 'track'];
  const roads = (id: string, classes: string[], minzoom: number, width: ExpressionSpecification, color: string) => ({
    id,
    type: 'line' as const,
    source: 'osm',
    'source-layer': 'transportation',
    minzoom,
    filter: ['in', ['get', 'class'], ['literal', classes]] as ExpressionSpecification,
    layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
    paint: { 'line-color': color, 'line-width': width },
  });

  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      ...(spending ? { spending: { type: 'geojson' as const, data: spending } } : {}),
    },
    light: { anchor: 'viewport', color: '#fff3dc', intensity: dark ? 0.25 : 0.4, position: [1.3, 210, 35] },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      {
        id: 'green',
        type: 'fill',
        source: 'osm',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'farmland', 'wetland']]],
        paint: { 'fill-color': c.green },
      },
      {
        id: 'school',
        type: 'fill',
        source: 'osm',
        'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['school', 'university', 'college', 'hospital', 'stadium']]],
        paint: { 'fill-color': c.school },
      },
      { id: 'park', type: 'fill', source: 'osm', 'source-layer': 'park', paint: { 'fill-color': c.park } },
      {
        id: 'park-trees',
        type: 'fill',
        source: 'osm',
        'source-layer': 'landcover',
        minzoom: 13,
        filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]],
        paint: { 'fill-pattern': 'trees', 'fill-opacity': 0.9 },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'osm',
        'source-layer': 'water',
        paint: { 'fill-color': c.water, 'fill-outline-color': c.waterEdge },
      },
      {
        id: 'river-edge',
        type: 'line',
        source: 'osm',
        'source-layer': 'waterway',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.waterEdge, 'line-width': grow(9, 1.5, 13, 6, 16, 17) },
      },
      {
        id: 'river',
        type: 'line',
        source: 'osm',
        'source-layer': 'waterway',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': c.water, 'line-width': grow(9, 1, 13, 4, 16, 13) },
      },
      roads('road-minor-edge', minor, 13, grow(13, 1.6, 15, 6, 18, 26), c.roadEdge),
      roads('road-middle-edge', middle, 11, grow(11, 1.6, 14, 7.5, 18, 34), c.roadEdge),
      roads('road-major-edge', major, 7, grow(7, 1.2, 11, 4, 14, 11, 18, 44), c.roadEdge),
      roads('road-minor', minor, 13, grow(13, 0.9, 15, 4, 18, 22), c.road),
      roads('road-middle', middle, 11, grow(11, 0.9, 14, 5, 18, 29), c.road),
      roads('road-major', major, 7, grow(7, 0.7, 11, 2.6, 14, 8, 18, 38), c.roadMajor),
      {
        id: 'rail',
        type: 'line',
        source: 'osm',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: ['in', ['get', 'class'], ['literal', ['rail', 'transit']]],
        paint: { 'line-color': c.rail, 'line-width': grow(11, 1, 16, 4), 'line-dasharray': [2, 1.4] },
      },
      {
        id: 'building',
        type: 'fill-extrusion',
        source: 'osm',
        'source-layer': 'building',
        minzoom: 13,
        paint: {
          'fill-extrusion-color': [
            'match',
            // ID di ubin = ID OSM x 10 + jenis, jadi angka terakhirnya selalu sama
            ['%', ['floor', ['/', ['to-number', ['id'], 0], 10]], 5],
            1, c.buildings[1],
            2, c.buildings[2],
            3, c.buildings[3],
            4, c.buildings[4],
            c.buildings[0],
          ],
          // Gedung sedikit ditinggikan agar terasa seperti maket
          'fill-extrusion-height': ['*', ['max', ['to-number', ['get', 'render_height'], 6], 6], 1.35],
          'fill-extrusion-base': ['to-number', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.92,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      {
        id: 'road-name',
        type: 'symbol',
        source: 'osm',
        'source-layer': 'transportation_name',
        minzoom: 13,
        layout: {
          'symbol-placement': 'line',
          'text-field': NAME,
          'text-font': FONT,
          'text-size': grow(13, 10, 17, 14),
          'text-letter-spacing': 0.02,
        },
        paint: { 'text-color': c.textSoft, 'text-halo-color': c.halo, 'text-halo-width': 1.8 },
      },
      {
        id: 'water-name',
        type: 'symbol',
        source: 'osm',
        'source-layer': 'water_name',
        layout: { 'text-field': NAME, 'text-font': ['Noto Sans Italic'], 'text-size': 12 },
        paint: { 'text-color': c.waterText, 'text-halo-color': c.halo, 'text-halo-width': 1.2 },
      },
      {
        id: 'poi',
        type: 'symbol',
        source: 'osm',
        'source-layer': 'poi',
        minzoom: 14.5,
        filter: [
          'all',
          ['in', ['get', 'class'], ['literal', Object.keys(POI_ICON)]],
          ['<=', ['get', 'rank'], ['step', ['zoom'], 6, 16, 16, 17, 60]],
        ],
        layout: {
          'icon-image': [
            'match',
            ['get', 'class'],
            ...Object.entries(POI_ICON).flatMap(([k, v]) => [k, `tempat:${v}`]),
            'tempat:toko',
          ] as unknown as ExpressionSpecification,
          'text-field': NAME,
          'text-font': FONT,
          'text-size': 11,
          'text-anchor': 'top',
          'text-offset': [0, 1],
          'text-max-width': 8,
          'text-optional': true,
        },
        paint: { 'text-color': c.textSoft, 'text-halo-color': c.halo, 'text-halo-width': 1.6 },
      },
      {
        id: 'place',
        type: 'symbol',
        source: 'osm',
        'source-layer': 'place',
        filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'suburb', 'quarter', 'village']]],
        layout: {
          'text-field': NAME,
          'text-font': FONT,
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            6, ['match', ['get', 'class'], 'city', 13, 10],
            14, ['match', ['get', 'class'], 'city', 20, 'town', 17, 15],
          ],
          'text-max-width': 7,
        },
        paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 2 },
      },
      // Hijau digambar lebih dulu, jadi merah tetap terlihat di tempat keduanya bertemu
      ...(spending ? [heat('income', HEAT_GREEN), heat('expense', HEAT_RED)] : []),
    ],
  };
}

/** Ikon tempat umum dan pola pohon hutan, digambar dari SVG saat peta memintanya. */
export async function drawMapImage(id: string): Promise<ImageData | null> {
  const trees = id === 'trees';
  if (!trees && !id.startsWith('tempat:')) return null;
  const image = new Image(120, 120);
  image.src = `/ikon/tempat/${trees ? 'taman' : id.slice(7)}.svg`;
  await image.decode();
  const size = trees ? 96 : 52;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  if (trees) {
    ctx.drawImage(image, 4, 4, 42, 42);
    ctx.drawImage(image, 54, 54, 34, 34);
  } else {
    ctx.drawImage(image, 0, 0, size, size);
  }
  return ctx.getImageData(0, 0, size, size);
}
