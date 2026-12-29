import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl';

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

const POI_EMOJI: Record<string, string> = {
  school: '🏫',
  college: '🎓',
  hospital: '🏥',
  fuel: '⛽',
  cafe: '☕',
  restaurant: '🍜',
  fast_food: '🍔',
  grocery: '🛒',
  shop: '🛍️',
  bank: '🏦',
  railway: '🚉',
  park: '🌳',
  cinema: '🎬',
  lodging: '🏨',
};

export const EMPTY_GEOJSON: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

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
          ['in', ['get', 'class'], ['literal', Object.keys(POI_EMOJI)]],
          ['<=', ['get', 'rank'], ['step', ['zoom'], 6, 16, 16, 17, 60]],
        ],
        layout: {
          'icon-image': [
            'match',
            ['get', 'class'],
            ...Object.entries(POI_EMOJI).flatMap(([k, v]) => [k, `emoji:${v}`]),
            'emoji:📍',
          ] as unknown as ExpressionSpecification,
          'icon-size': 0.5,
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
      ...(spending
        ? [
            {
              id: 'heat',
              type: 'heatmap' as const,
              source: 'spending',
              paint: {
                'heatmap-weight': ['get', 'weight'] as ExpressionSpecification,
                'heatmap-intensity': grow(6, 1.5, 11, 2, 16, 2.6),
                'heatmap-radius': grow(6, 22, 9, 42, 11, 74, 13, 130, 16, 300),
                'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.85, 16, 0.6] as ExpressionSpecification,
                'heatmap-color': [
                  'interpolate', ['linear'], ['heatmap-density'],
                  0, 'rgba(255,221,120,0)',
                  0.06, 'rgba(255,221,120,.35)',
                  0.2, 'rgba(255,200,87,.72)',
                  0.42, 'rgba(250,150,66,.86)',
                  0.68, 'rgba(235,92,52,.93)',
                  1, 'rgba(201,42,36,.97)',
                ] as ExpressionSpecification,
              },
            },
          ]
        : []),
    ],
  };
}

/** Menggambar emoji atau pola pohon ke kanvas saat peta memintanya. */
export function drawMapImage(id: string): ImageData | null {
  const trees = id === 'trees';
  if (!trees && !id.startsWith('emoji:')) return null;
  const size = trees ? 96 : 44;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (trees) {
    ctx.font = '30px sans-serif';
    ctx.fillText('🌳', 24, 26);
    ctx.font = '24px sans-serif';
    ctx.fillText('🌳', 70, 70);
  } else {
    ctx.font = '34px sans-serif';
    ctx.fillText(id.slice(6), size / 2, size / 2 + 2);
  }
  return ctx.getImageData(0, 0, size, size);
}
