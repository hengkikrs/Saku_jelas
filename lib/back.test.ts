import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackStack } from './back';

/** Riwayat browser tiruan: `go` dan tombol Kembali baru terasa setelah `flush`, seperti aslinya. */
function browser(initial: unknown = { __NA: true }, before: unknown[] = []) {
  const entries: unknown[] = [...before, initial];
  let at = entries.length - 1;
  let left = false;
  const jobs: (() => void)[] = [];
  const listeners = { popstate: [] as ((e: { state?: unknown }) => void)[], click: [] as ((e: object) => void)[] };
  const history = {
    scrollRestoration: 'auto' as ScrollRestoration,
    get state() {
      return entries[at];
    },
    pushState(state: unknown) {
      entries.splice(++at, Infinity, state);
    },
    go(by = 0) {
      jobs.push(() => {
        if (at + by < 0) return void (left = true);
        at += by;
        listeners.popstate.forEach((tell) => tell({ state: entries[at] }));
      });
    },
  };
  const stack = createBackStack({
    history,
    addEventListener: (type, listener) => void listeners[type].push(listener),
    later: (job) => void jobs.push(job),
  });
  const flush = () => {
    while (jobs.length) jobs.shift()!();
  };
  flush();
  return {
    history,
    stack,
    flush,
    back: () => (history.go(-1), flush()),
    forward: () => (history.go(1), flush()),
    click: () => (listeners.click.forEach((tell) => tell({})), flush()),
    get left() {
      return left;
    },
    get depth() {
      return at - before.length;
    },
  };
}

test('tanpa yang terbuka, Kembali meninggalkan aplikasi seperti biasa', () => {
  const b = browser();
  b.back();
  assert.equal(b.left, true);
});

test('Kembali menutup yang teratas dulu, dan riwayatnya bersih setelah semua tertutup', () => {
  const b = browser();
  const closed: string[] = [];
  const open = (name: string) => {
    const drop = b.stack.open(() => (closed.push(name), drop()));
    b.flush();
  };
  open('hari');
  open('rincian');
  b.back();
  assert.deepEqual([closed, b.left], [['rincian'], false]);
  b.back();
  assert.deepEqual([closed, b.left, b.depth], [['rincian', 'hari'], false, 0]);
  assert.equal(b.history.scrollRestoration, 'auto');
  b.back();
  assert.equal(b.left, true);
});

test('form yang sudah diisi: Kembali bertanya, Kembali lagi menutup pertanyaannya, form tetap ada', () => {
  const b = browser();
  let asking: (() => void) | null = null;
  let open = true;
  b.stack.open(() => {
    const drop = b.stack.open(() => (drop(), (asking = null)));
    asking = drop;
  });
  b.flush();
  // Keduanya disiapkan saat form dibuka, bukan saat Kembali ditekan, karena Chrome melewati langkah tanpa sentuhan
  assert.equal(b.depth, 2);
  b.back();
  assert.ok(asking);
  b.back();
  assert.deepEqual([asking, open, b.left], [null, true, false]);
  b.click();
  assert.equal(b.depth, 2);
  open = false;
});

test('ditutup lewat tombolnya sendiri: langkah cadangan dibuang tanpa menutup yang lain', () => {
  const b = browser();
  let closed = 0;
  const drop = b.stack.open(() => closed++);
  b.flush();
  drop();
  b.flush();
  assert.deepEqual([closed, b.depth, b.left], [0, 0, false]);
  // Maju ke langkah cadangan yang sudah dibuang tidak meninggalkan halaman di sana
  b.forward();
  assert.equal(b.depth, 0);
});

test('form yang langsung diganti dialog lain memakai langkah yang sama', () => {
  const b = browser();
  const form = b.stack.open(() => assert.fail('form sudah tertutup'));
  b.flush();
  form();
  let closed = 0;
  const popup = b.stack.open(() => (closed++, popup()));
  b.flush();
  assert.equal(b.depth, 2);
  b.back();
  assert.deepEqual([closed, b.depth, b.left], [1, 0, false]);
});

test('dibuka lagi saat langkah lama sedang dibuang', () => {
  const b = browser();
  const first = b.stack.open(() => assert.fail('sudah tertutup'));
  b.flush();
  first();
  let closed = 0;
  // Pembuangannya sudah diminta, popstate-nya belum tiba
  b.stack.open(() => closed++)();
  const drop = b.stack.open(() => (closed++, drop()));
  b.flush();
  assert.deepEqual([closed, b.depth], [0, 2]);
  b.back();
  assert.deepEqual([closed, b.left], [1, false]);
});

test('halaman dimuat ulang saat form terbuka: Kembali tidak perlu ditekan berkali-kali', () => {
  const b = browser({ __NA: true, cuanchillLangkah: 2 }, [{ __NA: true }, { __NA: true, cuanchillLangkah: 1 }]);
  assert.equal(b.depth, -2);
  b.back();
  assert.equal(b.left, true);
});
