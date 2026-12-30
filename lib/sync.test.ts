import test from 'node:test';
import assert from 'node:assert/strict';
import { accountBalances, emptyWealth, pocketBalances, pocketRef, readWealth } from './accounts';
import { emptyData, type UserData } from './backup';
import { categoryBook } from './categories';
import { cleanTransaction } from './clean';
import { CloudError, Sync, type Cloud, type CloudProblem, type SyncView } from './sync';
import {
  KINDS,
  applyChanges,
  diffWealth,
  extendLog,
  noDocs,
  newLog,
  readHead,
  touchedSince,
  writeHead,
  type Change,
  type Docs,
  type DocWrite,
  type Kind,
} from './sync-data';
import { memoryStore } from './sync-device';
import type { BudgetItem, GoalItem, TransactionItem, TransferItem } from './types';

/* ---------- Server tiruan dengan aturan yang sama seperti Firestore ---------- */

class Server {
  docs: Record<Kind, Map<string, unknown>> = { transactions: new Map(), budgets: new Map(), goals: new Map() };
  head: { payload: string; savedAt: number } | null = null;
  version = 0;
  reads = 0;
  commits = 0;
  denyHead = false;
  refuse: ((w: DocWrite) => boolean) | null = null;
  watchers = new Set<() => void>();

  put(writes: DocWrite[]) {
    for (const w of writes) {
      const exists = this.docs[w.in].has(w.id);
      // Aturannya: membuat hanya bila belum ada, mengubah dan menghapus hanya bila ada
      if (w.create === exists || this.refuse?.(w)) throw new CloudError('denied', `${w.in}/${w.id}`);
    }
    for (const w of writes) {
      if (w.item) this.docs[w.in].set(w.id, structuredClone(w.item));
      else this.docs[w.in].delete(w.id);
    }
  }
  all(): Docs {
    return Object.fromEntries(KINDS.map((k) => [k, [...this.docs[k].values()].map((x) => structuredClone(x))])) as unknown as Docs;
  }
  wealth = () => readHead(this.head?.payload ?? 'null', 1).wealth;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function device(server: Server, store = memoryStore()) {
  const net: { problem: CloudProblem | null; loseAck: boolean } = { problem: null, loseAck: false };
  let view: SyncView | undefined;
  let views = 0;
  const reach = async () => {
    await tick();
    if (net.problem) throw new CloudError(net.problem);
  };
  const readHeadDoc = () => {
    if (server.denyHead) throw new CloudError('denied');
    server.reads++;
    return server.head ? readHead(server.head.payload, server.head.savedAt) : readHead('null', 0);
  };
  const cloud: Cloud = {
    watch(onHead) {
      const tell = () => {
        if (net.problem || server.denyHead) return;
        onHead(readHeadDoc());
      };
      server.watchers.add(tell);
      setTimeout(tell, 0);
      return () => server.watchers.delete(tell);
    },
    async transact(plan) {
      for (;;) {
        await reach();
        const version = server.version;
        const head = readHeadDoc();
        const next = plan(head);
        if (!next) return { head, written: false };
        await reach();
        if (server.version !== version) continue;
        assert.ok(next.writes.length < 500);
        server.put(next.writes);
        server.head = { payload: writeHead(next.head), savedAt: 1 };
        server.version++;
        server.commits++;
        for (const w of server.watchers) setTimeout(w, 0);
        if (net.loseAck) {
          net.loseAck = false;
          throw new CloudError('offline', 'jawabannya hilang');
        }
        return { head: readHead(server.head.payload, 1), written: true };
      }
    },
    async write(writes) {
      await reach();
      server.put(writes);
      server.version++;
    },
    async readAll() {
      await reach();
      const docs = server.all();
      server.reads += KINDS.reduce((n, k) => n + Math.max(1, docs[k].length), 0);
      return docs;
    },
    async readSome(wanted) {
      await reach();
      server.reads += wanted.length;
      const found = noDocs();
      for (const { in: kind, id } of wanted) {
        const doc = server.docs[kind].get(id);
        if (doc) (found[kind] as unknown[]).push(structuredClone(doc));
      }
      return found;
    },
    async count() {
      await reach();
      server.reads += 3;
      return Object.fromEntries(KINDS.map((k) => [k, server.docs[k].size])) as Record<Kind, number>;
    },
    async profile() {
      await reach();
      server.reads++;
      return { username: 'Pengguna', joinedAt: '2026-01-01' };
    },
  };
  let today = '2026-12-30';
  let keys = 0;
  const make = () =>
    new Sync({
      store,
      cloud: async () => {
        await reach();
        return cloud;
      },
      onView: (v) => {
        view = v;
        views++;
      },
      today: () => today,
      makeKey: () => `kunci-${Math.random().toString(36).slice(2)}-${keys++}`,
      retryAfter: null,
    });
  let sync = make();
  return {
    net,
    store,
    get sync() {
      return sync;
    },
    get view() {
      return view!;
    },
    get views() {
      return views;
    },
    /** Menutup aplikasi lalu membukanya lagi */
    async reopen(day = today) {
      sync.stop();
      await tick();
      today = day;
      sync = make();
      await sync.start();
    },
    async do(...changes: Change[]) {
      await sync.commit(changes);
      await sync.sync();
    },
  };
}
const settle = async (...devices: ReturnType<typeof device>[]) => {
  for (let i = 0; i < 6; i++) {
    for (const d of devices) await d.sync.sync();
    await tick();
    await tick();
  }
};

const tx = (id: string, patch: Partial<TransactionItem> = {}): TransactionItem =>
  cleanTransaction(id, 'u', { title: id, merchant: id, amount: 1000, category: 'Hiburan', date: '2026-12-01', time: '10:00', ...patch });
const move = (id: string, from: string, to: string): TransferItem => ({ id, from, to, amount: 5, date: '2026-12-01', time: '10:00', notes: '' });
const goal = (id: string, currentAmount = 0): GoalItem => ({
  id, ownerId: 'u', name: id, targetAmount: 1e6, currentAmount, deadline: '', color: 'teal',
});
const budget = (id: string, limitAmount: number, category: BudgetItem['category'] = 'Hiburan'): BudgetItem => ({
  id, ownerId: 'u', category, limitAmount, month: '2026-12',
});
const account = (id: string, name: string, opening = 0): Change => ({
  do: 'account', id, fresh: true, set: { name, kind: 'bank', holder: '', number: '', opening },
});
const plain = (data: UserData) => {
  const sorted = <T extends { id: string }>(items: T[]) => [...items].sort((a, b) => a.id.localeCompare(b.id));
  const wealth = readWealth(JSON.parse(JSON.stringify(data.wealth)))!;
  return JSON.parse(
    JSON.stringify({
      transactions: sorted(data.transactions),
      budgets: sorted(data.budgets),
      goals: sorted(data.goals),
      wealth: { ...wealth, accounts: sorted(wealth.accounts), transfers: sorted(wealth.transfers), items: sorted(wealth.items) },
    })
  );
};
const names = (d: ReturnType<typeof device>) => d.view.data.wealth.accounts.map((a) => a.name).join();

/* ---------- Data tertimpa ---------- */

test('akun yang ditambah di dua perangkat sama-sama ada', async () => {
  const server = new Server();
  const [a, b] = [device(server), device(server)];
  await a.sync.start();
  await b.sync.start();
  b.net.problem = 'offline';
  await b.do(account('ovo', 'OVO'));
  await a.do(account('dana', 'DANA'));
  b.net.problem = null;
  await settle(a, b);
  assert.equal(names(a), 'Cash,DANA,OVO');
  assert.equal(names(b), 'Cash,DANA,OVO');
  assert.deepEqual(server.wealth().accounts.map((x) => x.id), ['utama', 'dana', 'ovo']);
});

test('dua perangkat mengubah bagian berbeda dari akun, aset, dan kategori yang sama', async () => {
  const server = new Server();
  const [a, b] = [device(server), device(server)];
  await a.sync.start();
  await a.do(
    account('bri', 'BRI', 500),
    { do: 'asset', id: 'emas', fresh: true, set: { name: 'Emas', kind: 'asset' }, values: [['2026-10-01', 100]] },
    { do: 'category', item: { id: 'kkopi01', name: 'Kopi', icon: 'kopi' as never, color: '#5f9e8f' } }
  );
  await b.sync.start();
  a.net.problem = b.net.problem = 'offline';
  await a.do(
    { do: 'account', id: 'bri', set: { name: 'BRI Gaji' } },
    { do: 'asset', id: 'emas', set: {}, values: [['2026-11-01', 110]] },
    { do: 'category', item: { id: 'Hiburan', name: 'Main', icon: 'hiburan', color: '#a88bb5' } }
  );
  await b.do(
    { do: 'account', id: 'bri', set: { opening: 900 } },
    { do: 'asset', id: 'emas', set: {}, values: [['2026-12-01', 120]] },
    { do: 'dropCategory', id: 'kkopi01', into: 'Belanja Harian' }
  );
  a.net.problem = b.net.problem = null;
  await settle(a, b);
  for (const d of [a, b]) {
    const { accounts, items, categories } = d.view.data.wealth;
    assert.deepEqual([accounts[1].name, accounts[1].opening], ['BRI Gaji', 900]);
    assert.deepEqual(items[0].values.map((v) => v.value), [100, 110, 120]);
    assert.equal(categoryBook(categories).name('Hiburan'), 'Main');
    assert.equal(categoryBook(categories).resolve('kkopi01'), 'Belanja Harian');
  }
});

test('setoran kantong dari dua perangkat sama-sama terhitung', async () => {
  const server = new Server();
  const [a, b] = [device(server), device(server)];
  await a.sync.start();
  await a.do({ do: 'putGoal', item: goal('liburan', 100) });
  await b.sync.start();
  a.net.problem = b.net.problem = 'offline';
  await a.do({ do: 'fillGoal', id: 'liburan', amount: 50 });
  await b.do({ do: 'fillGoal', id: 'liburan', amount: 30 });
  a.net.problem = b.net.problem = null;
  await settle(a, b);
  assert.deepEqual([a.view.data.goals[0].currentAmount, b.view.data.goals[0].currentAmount], [180, 180]);
});

test('batas anggaran yang dipasang di dua perangkat tidak menjadi dua', async () => {
  const server = new Server();
  const [a, b] = [device(server), device(server)];
  await a.sync.start();
  await b.sync.start();
  a.net.problem = b.net.problem = 'offline';
  await a.do({ do: 'putBudget', item: budget('b-a', 100) });
  await b.do({ do: 'putBudget', item: budget('b-b', 200) });
  a.net.problem = null;
  await settle(a);
  b.net.problem = null;
  await settle(b, a);
  assert.deepEqual(a.view.data.budgets.map((x) => x.limitAmount), [200]);
  assert.equal(server.docs.budgets.size, 1);
});

test('kategori bernama sama dari dua perangkat disatukan', async () => {
  const server = new Server();
  const [a, b] = [device(server), device(server)];
  await a.sync.start();
  await b.sync.start();
  b.net.problem = 'offline';
  const kopi = (id: string): Change => ({ do: 'category', item: { id: id as never, name: 'Kopi', icon: 'lain', color: '#5f9e8f' } });
  await a.do(kopi('kaaaaaa'), { do: 'putTransaction', item: tx('t1', { category: 'kaaaaaa' }) });
  await b.do(kopi('kbbbbbb'), { do: 'putTransaction', item: tx('t2', { category: 'kbbbbbb' }) });
  b.net.problem = null;
  await settle(a, b);
  const book = categoryBook(a.view.data.wealth.categories);
  assert.deepEqual(a.view.data.transactions.map((t) => book.name(t.category)), ['Kopi', 'Kopi']);
  assert.equal(book.expense.filter((id) => book.name(id) === 'Kopi').length, 1);
});

test('catatan yang dihapus di satu perangkat dan diubah di perangkat lain tidak hilang', async () => {
  const server = new Server();
  const [a, b] = [device(server), device(server)];
  await a.sync.start();
  await a.do({ do: 'putTransaction', item: tx('t1') }, { do: 'putTransaction', item: tx('t2') });
  await b.sync.start();
  b.net.problem = 'offline';
  await b.do({ do: 'putTransaction', item: tx('t1', { amount: 7 }) }, { do: 'dropTransaction', id: 't2' });
  await a.do({ do: 'dropTransaction', id: 't1' }, { do: 'dropTransaction', id: 't2' });
  b.net.problem = null;
  await settle(a, b);
  assert.deepEqual(a.view.data.transactions.map((t) => [t.id, t.amount]), [['t1', 7]]);
  assert.equal(b.view.refused, 0);
});

test('transfer ke akun yang keburu dihapus pindah ke akun utama, total uang tetap', async () => {
  const server = new Server();
  const [a, b] = [device(server), device(server)];
  await a.sync.start();
  await a.do(account('bri', 'BRI', 1000), account('ovo', 'OVO', 200));
  await b.sync.start();
  b.net.problem = 'offline';
  await b.do({ do: 'putTransfer', item: { id: 'f1', from: 'bri', to: 'ovo', amount: 300, date: '2026-12-01', time: '10:00', notes: '' } });
  await a.do({ do: 'dropAccount', id: 'ovo' });
  b.net.problem = null;
  await settle(a, b);
  const balance = accountBalances(a.view.data.wealth, [], '2026-12-30');
  assert.deepEqual([balance.get('bri'), balance.get('utama')], [700, 500]);
});

/* ---------- Simpan saat offline ---------- */

test('menyimpan saat offline selesai seketika, bertahan setelah ditutup, dan terkirim saat online', async () => {
  const server = new Server();
  const a = device(server);
  await a.sync.start();
  a.net.problem = 'offline';
  await a.do({ do: 'putTransaction', item: tx('t1') });
  assert.deepEqual([a.view.data.transactions.length, a.view.pending, a.view.problem], [1, 1, 'offline']);
  await a.reopen();
  assert.deepEqual([a.view.ready, a.view.data.transactions.length, a.view.pending], [true, 1, 1]);
  assert.equal(server.docs.transactions.size, 0);
  a.net.problem = null;
  await a.sync.sync();
  assert.deepEqual([server.docs.transactions.size, a.view.pending, a.view.problem], [1, 0, null]);
});

test('jawaban server hilang: kiriman ulang tidak menggandakan setoran', async () => {
  const server = new Server();
  const a = device(server);
  await a.sync.start();
  await a.do({ do: 'putGoal', item: goal('g', 0) });
  a.net.loseAck = true;
  await a.do({ do: 'fillGoal', id: 'g', amount: 50 }, { do: 'putTransaction', item: tx('t1') });
  assert.equal(a.view.pending, 2);
  assert.equal(server.docs.transactions.size, 1);
  await settle(a);
  assert.deepEqual([a.view.pending, a.view.data.goals[0].currentAmount, a.view.data.transactions.length], [0, 50, 1]);
});

test('belum pernah dimuat dan offline: tidak dianggap kosong', async () => {
  const server = new Server();
  const [a, b] = [device(server), device(server)];
  await a.sync.start();
  await a.do({ do: 'putTransaction', item: tx('t1') });
  b.net.problem = 'offline';
  await b.sync.start();
  assert.deepEqual([b.view.ready, b.view.problem], [false, 'offline']);
  b.net.problem = null;
  await b.sync.sync();
  assert.deepEqual([b.view.ready, b.view.data.transactions.length], [true, 1]);
});

test('kiriman yang ditolak tidak menahan yang lain, tetap tampil, dan dicoba lagi saat dibuka', async () => {
  const server = new Server();
  const a = device(server);
  await a.sync.start();
  server.refuse = (w) => w.id === 'buruk';
  await a.do({ do: 'putTransaction', item: tx('t1') }, { do: 'putTransaction', item: tx('buruk') }, { do: 'putTransaction', item: tx('t2') });
  assert.deepEqual([...server.docs.transactions.keys()], ['t1', 't2']);
  assert.deepEqual([a.view.data.transactions.length, a.view.refused, a.view.pending], [3, 1, 0]);
  server.refuse = null;
  await a.reopen();
  await settle(a);
  assert.deepEqual([server.docs.transactions.size, a.view.refused], [3, 0]);
});

test('keluar: salinan dihapus, kecuali masih ada yang belum terkirim', async () => {
  const server = new Server();
  const a = device(server);
  await a.sync.start();
  a.net.problem = 'offline';
  await a.do({ do: 'putTransaction', item: tx('t1') });
  assert.equal(await a.sync.leave(), false);
  a.net.problem = null;
  await a.sync.sync();
  assert.equal(await a.sync.leave(), true);
  assert.equal((await a.store.load()).base, null);
});

/* ---------- Kuota ---------- */

test('membuka lagi tanpa perubahan membaca satu dokumen saja, berapa pun catatannya', async () => {
  const server = new Server();
  const [a, b] = [device(server), device(server)];
  await a.sync.start();
  await a.do(...Array.from({ length: 1000 }, (_, i): Change => ({ do: 'putTransaction', item: tx(`t${i}`) })));
  await b.sync.start();
  await settle(a, b);
  assert.equal(b.view.data.transactions.length, 1000);

  server.reads = 0;
  await b.reopen();
  await settle(b);
  assert.equal(server.reads, 1);

  server.reads = 0;
  await a.do({ do: 'putTransaction', item: tx('baru') });
  await settle(a, b);
  assert.equal(b.view.data.transactions.length, 1001);
  assert.ok(server.reads <= 6, `membaca ${server.reads}`);
});

test('sekali sehari jumlahnya dicocokkan, jadi tulisan versi lama aplikasi ikut terbaca', async () => {
  const server = new Server();
  const a = device(server);
  await a.sync.start();
  await a.do({ do: 'putTransaction', item: tx('t1') });
  server.docs.transactions.set('lama', tx('lama'));
  await a.reopen();
  assert.equal(a.view.data.transactions.length, 1);
  await a.reopen('2026-12-31');
  assert.equal(a.view.data.transactions.length, 2);
  server.reads = 0;
  await a.reopen('2026-12-31');
  await settle(a);
  assert.equal(server.reads, 1);
});

test('versi lama aplikasi menulis daftar akun tanpa daftar perubahan: semuanya dibaca ulang sekali', async () => {
  const server = new Server();
  const a = device(server);
  await a.sync.start();
  await a.do(account('bri', 'BRI'));
  server.docs.transactions.set('lama', tx('lama'));
  server.head = { payload: JSON.stringify({ ...emptyWealth(), accounts: [...server.wealth().accounts, { id: 'ovo', name: 'OVO', kind: 'ewallet', holder: '', number: '', opening: 0 }] }), savedAt: 2 };
  server.version++;
  await a.reopen();
  await settle(a);
  assert.equal(names(a), 'Cash,BRI,OVO');
  assert.equal(a.view.data.transactions.length, 1);
  assert.ok(readHead(server.head.payload, 1).log);
});

test('aturan Firestore lama: catatan tetap terkirim, daftar akun menunggu sampai aturannya terbit', async () => {
  const server = new Server();
  server.denyHead = true;
  const a = device(server);
  await a.sync.start();
  await a.do(account('bri', 'BRI'), { do: 'putTransaction', item: tx('t1') }, { do: 'putTransaction', item: tx('t2') });
  await a.do({ do: 'dropTransaction', id: 't2' });
  assert.deepEqual([server.docs.transactions.size, a.view.pending, a.view.wealthSynced, names(a)], [1, 0, false, 'Cash,BRI']);
  server.denyHead = false;
  await a.reopen();
  await settle(a);
  assert.deepEqual([a.view.wealthSynced, server.wealth().accounts.length, a.view.data.transactions.length], [true, 2, 1]);
});

test('impor besar terkirim bertahap', async () => {
  const server = new Server();
  const [a, b] = [device(server), device(server)];
  await a.sync.start();
  await b.sync.start();
  await a.do(...Array.from({ length: 1130 }, (_, i): Change => ({ do: 'putTransaction', item: tx(`t${i}`) })));
  await settle(a, b);
  assert.deepEqual([server.docs.transactions.size, a.view.pending, b.view.data.transactions.length], [1130, 0, 1130]);
});

/* ---------- Acak ---------- */

test('tiga perangkat, perubahan acak, koneksi putus-sambung: semuanya berakhir sama', { timeout: 60_000 }, async () => {
  let seed = 7;
  const rand = (n: number) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  for (let game = 0; game < 25; game++) {
    const server = new Server();
    const devices = [device(server), device(server), device(server)];
    for (const d of devices) await d.sync.start();
    await devices[0].do({ do: 'putGoal', item: goal('g', 0) });
    await settle(...devices);
    let filled = 0;
    let deposited = 0;
    const kept = new Set<string>();
    const added = new Set<string>();
    for (let step = 0; step < 40; step++) {
      const d = devices[rand(3)];
      const { data } = d.view;
      const pick = <T,>(items: T[]) => items[rand(items.length)];
      const id = `${game}x${step}`;
      const accounts = data.wealth.accounts.slice(1);
      const options: (() => Change | null)[] = [
        () => (added.add(`n${id}`), { do: 'putTransaction', item: tx(`n${id}`, { amount: 1 + rand(99) }) }),
        () => (data.transactions.length ? { do: 'putTransaction', item: { ...pick(data.transactions), amount: 1 + rand(99) } } : null),
        () => (data.transactions.length ? { do: 'dropTransaction', id: pick(data.transactions).id } : null),
        () => (kept.add(`a${id}`), account(`a${id}`, `Akun ${id}`, rand(100))),
        () => (accounts.length > 3 ? (kept.delete(accounts[0].id), { do: 'dropAccount', id: accounts[0].id }) : null),
        () => ({ do: 'account', id: pick(data.wealth.accounts).id, set: { opening: rand(500) } }),
        () => {
          const amount = 1 + rand(50);
          filled += amount;
          return { do: 'fillGoal', id: 'g', amount };
        },
        () => {
          deposited += 7;
          return { do: 'putTransfer', item: { ...move(`d${id}`, pick(data.wealth.accounts).id, pocketRef('g')), amount: 7 } };
        },
        () => ({ do: 'putGoal', item: goal('h', 0) }),
        () => ({ do: 'putTransfer', item: move(`h${id}`, pick(data.wealth.accounts).id, pocketRef('h')) }),
        () => ({ do: 'dropGoal', id: 'h', into: pick(data.wealth.accounts).id }),
        () => ({ do: 'putBudget', item: budget(`b${id}`, 1 + rand(900), pick(['Hiburan', 'Transportasi', 'Kesehatan'])) }),
        () => ({ do: 'dropBudgetsOf', category: 'Hiburan' }),
        () => ({ do: 'dropCategory', id: 'Hiburan', into: 'Transportasi' }),
        () => ({ do: 'restoreCategory', id: 'Hiburan' }),
        () => ({ do: 'category', item: { id: `k${id.replace('x', 'y')}zz` as never, name: `K ${id}`, icon: 'lain', color: '#5f9e8f' } }),
        () => ({ do: 'putTransfer', item: move(`f${id}`, 'utama', pick(data.wealth.accounts).id) }),
        () => ({ do: 'rename', username: `Nama ${id}` }),
      ];
      const change = options[rand(options.length)]();
      if (change) await d.sync.commit([change]);
      if (rand(4) === 0) d.net.problem = d.net.problem ? null : 'offline';
      if (rand(6) === 0) d.net.loseAck = true;
      if (rand(9) === 0) await d.reopen();
      if (rand(3) === 0) await tick();
    }
    for (const d of devices) {
      d.net.problem = null;
      d.net.loseAck = false;
    }
    await settle(...devices);
    const truth = plain({ ...emptyData(), ...server.all(), wealth: server.wealth() });
    for (const d of devices) {
      assert.deepEqual([d.view.pending, d.view.refused, d.view.problem], [0, 0, null], `permainan ${game}`);
      assert.deepEqual(plain(d.view.data), truth, `permainan ${game}`);
    }
    assert.equal(devices[0].view.data.goals.find((g) => g.id === 'g')?.currentAmount, filled, 'setoran');
    assert.equal(pocketBalances(truth.wealth.transfers, '2026-12-31').get('g') ?? 0, deposited, 'setoran dari akun');
    // Tidak ada uang yang tersangkut di akun atau kantong yang sudah tidak ada
    const places = new Set([...truth.wealth.accounts.map((a: { id: string }) => a.id), ...truth.goals.map((g: GoalItem) => pocketRef(g.id))]);
    for (const t of truth.wealth.transfers) assert.ok(places.has(t.from) && places.has(t.to), `${t.from} ke ${t.to} di permainan ${game}`);
    const ids = new Set(truth.wealth.accounts.map((a: { id: string }) => a.id));
    for (const id of kept) assert.ok(ids.has(id), `akun ${id} hilang di permainan ${game}`);
    assert.equal(new Set(devices.map((d) => d.view.profile?.username)).size, 1);
    const perKey = truth.budgets.map((b: BudgetItem) => b.category);
    assert.equal(new Set(perKey).size, perKey.length, 'batas ganda');
  }
});

/* ---------- Bagian kecil ---------- */

test('daftar perubahan terbatas; perangkat yang terlalu lama tidak menyambung diminta membaca semuanya', () => {
  let log = newLog('k');
  const start = { key: 'k', n: log.n };
  const write = (id: string): DocWrite => ({ in: 'transactions', id, item: tx(id), create: true });
  log = extendLog(log, 'd', 1, [write('a')]);
  log = extendLog(log, 'd', 2, [{ in: 'transactions', id: 'a', item: null, create: false }]);
  assert.deepEqual(touchedSince(log, start), { read: [], gone: [{ in: 'transactions', id: 'a' }] });
  for (let i = 0; i < 450; i++) log = extendLog(log, 'd', i + 3, [write(`x${i}`)]);
  assert.equal(log.docs.length, 400);
  assert.equal(touchedSince(log, start), null);
  assert.equal(touchedSince(log, { key: 'k', n: log.n - 10 })?.read.length, 10);
  assert.equal(touchedSince(log, { key: 'lain', n: log.n }), null);
});

test('dokumen yang hampir penuh melepas daftar perubahannya, bukan daftar akunnya', () => {
  let log = newLog('k');
  for (let i = 0; i < 300; i++) log = extendLog(log, 'd', i, [{ in: 'transactions', id: `t${i}`, item: tx('t'), create: true }]);
  const wealth = { ...emptyWealth(), items: [{ id: 'a', name: 'x'.repeat(485_000), kind: 'asset' as const, values: [{ date: '2026-01-01', value: 1 }] }] };
  const payload = writeHead({ wealth, username: 'A', log, savedAt: 1 });
  assert.ok(payload.length <= 490_000);
  const head = readHead(payload, 1);
  assert.deepEqual([head.log?.n, head.log?.from, head.log?.docs.length, head.wealth.items.length], [log.n, log.n, 0, 1]);
});

test('selisih dua daftar kekayaan menghasilkan daftar yang kedua', () => {
  const prev = applyChanges(emptyData(), [
    account('bri', 'BRI', 10),
    account('ovo', 'OVO', 5),
    { do: 'asset', id: 'emas', fresh: true, set: { name: 'Emas', kind: 'asset' }, values: [['2026-01-01', 1], ['2026-02-01', 2]] },
  ]).wealth;
  const next = {
    ...prev,
    accounts: [prev.accounts[0], { ...prev.accounts[1], name: 'BRI Baru' }, prev.accounts[2]],
    items: [{ ...prev.items[0], values: [{ date: '2026-02-01', value: 9 }] }],
    transfers: [{ id: 'f', from: 'bri', to: 'ovo', amount: 1, date: '2026-01-01', time: '10:00', notes: '' }],
  };
  assert.deepEqual(applyChanges({ ...emptyData(), wealth: prev }, diffWealth(prev, next)).wealth, next);
  assert.deepEqual(diffWealth(next, next), []);
});
