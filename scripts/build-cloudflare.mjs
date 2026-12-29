// Menghasilkan satu build untuk dua tujuan:
//   out/ + dist/worker.js  -> Cloudflare Workers
//   dist/pages/            -> Cloudflare Pages (file statis + _worker.js)
import { spawnSync } from 'node:child_process';
import { cpSync, rmSync, writeFileSync } from 'node:fs';

function run(cmd, args, env = {}) {
  const { status } = spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } });
  if (status !== 0) process.exit(status ?? 1);
}

rmSync('out', { recursive: true, force: true });
rmSync('dist', { recursive: true, force: true });

run('bunx', ['next', 'build'], { BUILD_TARGET: 'cloudflare', NODE_ENV: 'production' });
run('bun', ['build', 'worker/index.ts', '--outfile', 'dist/worker.js', '--target', 'browser', '--minify']);

cpSync('out', 'dist/pages', { recursive: true });
cpSync('dist/worker.js', 'dist/pages/_worker.js');
writeFileSync('dist/pages/_routes.json', JSON.stringify({ version: 1, include: ['/api/*'], exclude: [] }));
