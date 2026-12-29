// Menghasilkan situs statis di out/ untuk Cloudflare Workers dan Cloudflare Pages.
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import './siapkan-ocr.mjs';

rmSync('out', { recursive: true, force: true });
const { status } = spawnSync('bunx', ['next', 'build'], {
  stdio: 'inherit',
  env: { ...process.env, BUILD_TARGET: 'cloudflare', NODE_ENV: 'production' },
});
process.exit(status ?? 1);
