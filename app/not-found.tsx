import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-canvas text-ink">
      <div className="max-w-md w-full bg-surface border border-line rounded-2xl p-8 text-center space-y-4">
        <p className="text-sm font-semibold text-brand-ink">
          404
        </p>
        <h1 className="text-xl font-bold">
          Halaman tidak ditemukan
        </h1>
        <p className="text-sm text-ink-2 leading-relaxed">
          Maaf, halaman yang Anda cari tidak tersedia. Kembali ke ringkasan keuangan untuk melanjutkan pencatatan.
        </p>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-brand hover:bg-brand-strong text-white text-sm font-medium transition-colors"
          >
            Kembali ke SakuJelas
          </Link>
        </div>
      </div>
    </div>
  );
}
