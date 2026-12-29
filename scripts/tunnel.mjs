// Membuka SakuJelas ke internet lewat Cloudflare Quick Tunnel (tanpa akun).
//   bun run tunnel            build produksi lalu buka tunnel
//   bun run tunnel -- --dev   mode dev, perubahan kode langsung terlihat
// Port bisa diganti dengan variabel PORT.
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');
const port = process.env.PORT || '3000';
const dev = process.argv.includes('--dev');
const cloudflared = process.env.CLOUDFLARED_BIN || 'cloudflared';
const localUrl = `http://127.0.0.1:${port}`;

if (spawnSync(cloudflared, ['--version']).error) {
  console.error(`cloudflared belum terpasang. Pasang dulu, lalu jalankan lagi:
  Windows : winget install --id Cloudflare.cloudflared
  macOS   : brew install cloudflared
  Linux   : https://pkg.cloudflare.com/`);
  process.exit(1);
}

const portInUse = await fetch(localUrl).then(
  () => true,
  () => false
);
if (portInUse) {
  console.error(`Port ${port} sudah dipakai. Hentikan programnya atau pilih port lain lewat PORT.`);
  process.exit(1);
}

if (!dev) {
  const build = spawnSync(process.execPath, [nextBin, 'build'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production' },
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

function start(command, args, options) {
  const child = spawn(command, args, { cwd: root, ...options });
  children.push(child);
  child.on('exit', (code) => stop(code ?? 1));
  return child;
}

start(process.execPath, [nextBin, dev ? 'dev' : 'start', '-H', '127.0.0.1', '-p', port], {
  stdio: ['ignore', 'inherit', 'inherit'],
});

let ready = false;
for (let i = 0; i < 60 && !ready && !stopping; i++) {
  ready = await fetch(localUrl).then(
    (res) => res.ok,
    () => false
  );
  if (!ready) await new Promise((resolve) => setTimeout(resolve, 500));
}

if (!ready) {
  if (!stopping) console.error('Aplikasi tidak merespons dalam 30 detik.');
  stop(1);
} else {
  const tunnel = start(cloudflared, ['tunnel', '--no-autoupdate', '--url', localUrl], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });

  let log = '';
  let url = null;
  let connected = false;
  tunnel.stderr.on('data', (chunk) => {
    const text = chunk.toString();
    log += text;
    for (const line of text.split('\n')) {
      if (/ ERR /.test(line)) console.error(line);
    }
    url ??= log.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0] ?? null;
    // URL dicetak hanya setelah tunnel tersambung, supaya link yang tampil pasti bisa dibuka
    if (url && !connected && /Registered tunnel connection/.test(log)) {
      connected = true;
      console.log(`
SakuJelas bisa dibuka di:
  ${url}

Siapa pun yang punya link ini bisa membukanya, termasuk memakai kuota pemindai struk Anda.
Link berganti setiap kali perintah ini dijalankan. Tekan Ctrl+C untuk menutup tunnel.
Agar "Masuk dengan Google" berfungsi, tambahkan domain di atas ke
Firebase Console > Authentication > Settings > Authorized domains.
`);
    }
  });
}
