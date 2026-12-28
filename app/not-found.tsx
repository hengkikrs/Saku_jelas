import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#F5F7F8] dark:bg-[#0B1117] text-slate-900 dark:text-slate-100">
      <div className="max-w-md w-full bg-white dark:bg-[#111923] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-4">
        <p className="font-mono text-sm font-semibold text-[#0F766E] dark:text-teal-400">
          404
        </p>
        <h1 className="text-xl font-semibold font-[var(--font-jakarta)]">
          Halaman tidak ditemukan
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Maaf, halaman yang Anda cari tidak tersedia. Kembali ke ringkasan keuangan untuk melanjutkan pencatatan.
        </p>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-medium transition-colors"
          >
            Kembali ke SakuJelas
          </Link>
        </div>
      </div>
    </div>
  );
}
