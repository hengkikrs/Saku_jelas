import type { GeoPoint } from './geo';

export type LocateResult = (GeoPoint & { accuracy: number }) | { error: string };

const LAST_POINT_KEY = 'cuanchill_last_point';

/** Membaca GPS sekali. Pesan galatnya menjelaskan apa yang bisa dilakukan pengguna. */
export function locateDevice(): Promise<LocateResult> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ error: 'Perangkat ini tidak menyediakan lokasi. Pilih titiknya di peta.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = { lat: coords.latitude, lng: coords.longitude, accuracy: Math.round(coords.accuracy) };
        rememberPoint(point);
        resolve(point);
      },
      (err) =>
        resolve({
          error:
            err.code === err.PERMISSION_DENIED
              ? 'Izin lokasi belum diberikan. Aktifkan di pengaturan browser, atau pilih titiknya di peta.'
              : 'Lokasi belum terbaca. Coba lagi di tempat terbuka, atau pilih titiknya di peta.',
        }),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  });
}

export function rememberPoint({ lat, lng }: GeoPoint) {
  try {
    window.localStorage.setItem(LAST_POINT_KEY, JSON.stringify({ lat, lng }));
  } catch {
    // hanya untuk kenyamanan, boleh gagal
  }
}

/** Titik terakhir yang dipakai, atau Monas bila belum pernah ada. */
export function lastPoint(): GeoPoint {
  try {
    const saved = JSON.parse(window.localStorage.getItem(LAST_POINT_KEY) ?? 'null') as GeoPoint | null;
    if (saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lng)) return saved;
  } catch {
    // abaikan
  }
  return { lat: -6.17539, lng: 106.82715 };
}
