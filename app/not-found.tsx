import Link from 'next/link';
import { Mascot } from '@/components/Mascot';
import { btnPrimary } from '@/components/ui';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-canvas text-ink">
      <div className="max-w-md w-full bg-surface border-2 border-edge shadow-card rounded-2xl p-8 text-center space-y-4">
        <Mascot pose="jelajah" className="mx-auto h-44" />
        <h1 className="text-xl font-bold">
          Halaman tidak ditemukan
        </h1>
        <p className="text-sm text-ink-2 leading-relaxed">
          Maaf, halaman yang Anda cari tidak tersedia. Kembali ke ringkasan keuangan untuk melanjutkan pencatatan.
        </p>
        <div className="pt-2">
          <Link
            href="/"
            className={btnPrimary}
          >
            Kembali ke CuanChill
          </Link>
        </div>
      </div>
    </div>
  );
}
