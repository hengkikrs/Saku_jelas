import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, DM_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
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
      className={`${jakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body
        className="font-sans antialiased bg-[#F5F7F8] text-[#0F172A] dark:bg-[#0B1117] dark:text-[#F1F5F9] overflow-x-hidden"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
