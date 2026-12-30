import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

/** Identitas aplikasi saat dipasang ke layar utama. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'CuanChill',
    short_name: 'CuanChill',
    description: 'Catatan keuangan pribadi dengan pindai struk, anggaran, tabungan, dan peta pengeluaran.',
    lang: 'id',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f6efe2',
    theme_color: '#365872',
    categories: ['finance', 'productivity'],
    icons: [
      { src: '/aplikasi/ikon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/aplikasi/ikon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/aplikasi/ikon-penuh-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
