// Menghasilkan situs statis di out/ untuk Cloudflare Workers dan Cloudflare Pages.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import './siapkan-ocr.mjs';

rmSync('out', { recursive: true, force: true });
const { status } = spawnSync('bunx', ['next', 'build'], {
  stdio: 'inherit',
  env: { ...process.env, BUILD_TARGET: 'cloudflare', NODE_ENV: 'production' },
});
if (status !== 0) process.exit(status ?? 1);

// Berkas yang dibutuhkan untuk membuka aplikasi saat offline. Polyfill hanya untuk browser yang tidak punya service worker.
const files = readdirSync('out/_next/static', { recursive: true })
  .map((path) => `/_next/static/${path.replaceAll('\\', '/')}`)
  .filter((path) => /\.(m?js|css|woff2)$/.test(path) && !/polyfills-|Manifest\.js$/.test(path))
  .sort();
const list = JSON.stringify(files);
const version = createHash('sha256').update(list).update(readFileSync('out/index.html')).digest('hex').slice(0, 12);
writeFileSync(
  'out/sw.js',
  readFileSync('scripts/sw.js', 'utf8').replace('__VERSI__', version).replace('__BERKAS__', () => list)
);
