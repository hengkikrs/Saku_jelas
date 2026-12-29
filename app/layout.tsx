import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'SakuJelas — Catatan Keuangan & Peta Pengeluaran',
  description:
    'Aplikasi catatan keuangan pribadi yang lengkap dengan peta pengeluaran interaktif (heatmap), anggaran, laporan visual, dan pemindai struk OCR otomatis.',
  openGraph: {
    title: 'SakuJelas — Catatan Keuangan & Peta Pengeluaran',
    description:
      'Aplikasi catatan keuangan pribadi yang lengkap dengan peta pengeluaran interaktif (heatmap), anggaran, laporan visual, dan pemindai struk OCR otomatis.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'SakuJelas — Catatan Keuangan & Peta Pengeluaran',
    description:
      'Aplikasi catatan keuangan pribadi yang lengkap dengan peta pengeluaran interaktif (heatmap), anggaran, laporan visual, dan pemindai struk OCR otomatis.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      className={jakarta.variable}
      suppressHydrationWarning
    >
      <body
        className="font-sans antialiased bg-canvas text-ink overflow-x-hidden"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
