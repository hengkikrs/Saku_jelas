import type { Metadata, Viewport } from 'next';
import { Fredoka, Nunito } from 'next/font/google';
// Di sini, bukan di berkas petanya: Next.js menahan seluruh halaman, termasuk ketikan di form,
// selama CSS yang dimuat belakangan masih diunduh.
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';

const fredoka = Fredoka({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-fredoka',
  display: 'swap',
});

const nunito = Nunito({
  subsets: ['latin'],
  weight: ['400', '600', '700', '800'],
  variable: '--font-nunito',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'CuanChill — Catatan Keuangan & Peta Pengeluaran',
  description:
    'Aplikasi catatan keuangan pribadi yang lengkap dengan peta pengeluaran interaktif (heatmap), anggaran, laporan visual, dan pemindai struk OCR otomatis.',
  openGraph: {
    title: 'CuanChill — Catatan Keuangan & Peta Pengeluaran',
    description:
      'Aplikasi catatan keuangan pribadi yang lengkap dengan peta pengeluaran interaktif (heatmap), anggaran, laporan visual, dan pemindai struk OCR otomatis.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CuanChill — Catatan Keuangan & Peta Pengeluaran',
    description:
      'Aplikasi catatan keuangan pribadi yang lengkap dengan peta pengeluaran interaktif (heatmap), anggaran, laporan visual, dan pemindai struk OCR otomatis.',
  },
};

/** Warna bilah status HP; AppShell menggantinya saat mode gelap. */
export const viewport: Viewport = { themeColor: '#365872' };

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      className={`${fredoka.variable} ${nunito.variable}`}
      suppressHydrationWarning
    >
      <body
        className="font-sans antialiased bg-canvas text-ink overflow-x-clip"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
