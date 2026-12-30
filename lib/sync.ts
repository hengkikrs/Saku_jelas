import type { UserData } from './backup';
import {
  KINDS,
  applyChanges,
  atCursor,
  cursorOf,
  docWrites,
  emptyHead,
  extendLog,
  isDocChange,
  mergeDocs,
  newLog,
  noDocs,
  receivedFrom,
  touchedSince,
  type Change,
  type Cursor,
  type DocWrite,
  type Docs,
  type Head,
  type Kind,
  type Touched,
} from './sync-data';

/* ---------- Yang dibutuhkan mesin ini ---------- */

export interface CloudProfile {
  username: string;
  joinedAt: string;
}

/** Kegagalan membawa `problem` supaya jelas mana yang cukup dicoba lagi. */
export type CloudProblem = 'offline' | 'quota' | 'denied' | 'busy';
export class CloudError extends Error {
  constructor(readonly problem: CloudProblem, message = '') {
    super(message || problem);
  }
}
const problemOf = (err: unknown): CloudProblem => (err instanceof CloudError ? err.problem : 'busy');

export interface Cloud {
  /** Memberi tahu tiap kali dokumen utama berubah, juga saat koneksi kembali. */
  watch(onHead: (head: Head) => void, onError: (err: CloudError) => void): () => void;
  /** Membaca lalu menulis tanpa bisa disela perangkat lain. `plan` null: hanya membaca. */
  transact(plan: (head: Head) => { head: Head; writes: DocWrite[] } | null): Promise<{ head: Head; written: boolean }>;
  /** Menulis tanpa dokumen utama, untuk aturan Firestore lama yang menolaknya. */
  write(writes: DocWrite[]): Promise<void>;
  readAll(): Promise<Docs>;
  readSome(docs: Touched['read']): Promise<Docs>;
  count(): Promise<Record<Kind, number>>;
  profile(): Promise<CloudProfile>;
}

/** Isi cloud yang terakhir diketahui. */
export interface Base {
  data: UserData;
  /** null: belum tersambung ke daftar perubahan, jadi pembacaan berikutnya mengambil semuanya */
  cursor: Cursor | null;
  profile: CloudProfile;
  /** Tanggal terakhir jumlah dokumennya dicocokkan */
  checkedOn: string;
  /** Berganti tiap kali disimpan, supaya isi yang sama tidak menggambar ulang layar */
  stamp: string;
}
export interface Queued {
  no: number;
  change: Change;
  /** Ditolak server; tetap tampil di perangkat ini dan dicoba lagi saat aplikasi dibuka berikutnya */
  refused?: true;
}
/** Perubahan yang belum sampai ke cloud. */
export interface Queue {
  device: string;
  last: number;
  items: Queued[];
}

export interface DeviceStore {
  load(): Promise<{ base: Base | null; queue: Queue }>;
  /** Tiap perubahan dihitung dari isi terbaru, karena tab lain bisa menyimpan pada saat yang sama. */
  saveQueue(change: (queue: Queue) => Queue): Promise<Queue>;
  saveBase(base: Base, change: (queue: Queue) => Queue): Promise<Queue>;
  clear(): Promise<void>;
}

export interface SyncView {
  /** false selama belum ada isi yang bisa ditampilkan */
  ready: boolean;
  data: UserData;
  profile: CloudProfile | null;
  /** Perubahan yang sudah tersimpan di perangkat tetapi belum sampai ke cloud */
  pending: number;
  refused: number;
  problem: CloudProblem | null;
  /** false bila aturan Firestore lama menolak daftar akun, jadi daftarnya hanya di perangkat ini */
  wealthSynced: boolean;
}

export interface SyncOptions {
  store: DeviceStore;
  /** Dimuat terpisah: tanpa internet, isi di perangkat tetap bisa dibuka */
  cloud: () => Promise<Cloud>;
  onView: (view: SyncView) => void;
  /** Memberi tahu tab lain */
  onStored?: () => void;
  /** Perubahan yang ditinggalkan versi lama aplikasi di perangkat ini, bila lebih baru daripada isi cloud */
  inherit?: (cloudSavedAt: number) => Change[];
  /** Satu tab saja yang berbicara dengan cloud pada satu waktu */
  lock?: <T>(job: () => Promise<T>) => Promise<T>;
  online?: () => boolean;
  today: () => string;
  makeKey: () => string;
  /** Tidak ada percobaan ulang otomatis bila null, untuk pengujian */
  retryAfter?: ((attempt: number, problem: CloudProblem) => number) | null;
}

const BATCH = 400;
/** Batas Firestore 500 tulisan per transaksi, disisakan untuk dokumen utama dan profil */
const WRITES_MAX = 450;
const TRIES = 12;

const waitBefore = (attempt: number, problem: CloudProblem) =>
  problem === 'quota' ? 15 * 60_000 : Math.min(5 * 60_000, 4_000 * 2 ** Math.min(attempt, 7));

export class Sync {
  private base: Base | null = null;
  private queue: Queue = { device: '', last: 0, items: [] };
  private loaded: Promise<void>;
  private connection: Promise<Cloud> | null = null;
  private unwatch: (() => void) | null = null;
  private seen: Head | null = null;
  private legacy = false;
  private problem: CloudProblem | null = null;
  private stopped = false;
  private running: Promise<void> | null = null;
  private again = false;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private shown: { base: Base | null; items: Queued[]; data: UserData } | null = null;

  constructor(private readonly options: SyncOptions) {
    this.loaded = this.load();
  }

  /** Menampilkan isi di perangkat, lalu menyamakannya dengan cloud. */
  async start(): Promise<void> {
    await this.loaded;
    if (this.stopped) return;
    if (this.queue.items.some((q) => q.refused)) {
      // Diberi nomor baru: nomor lamanya sudah dilewati, jadi akan dianggap pernah diterima
      this.queue = await this.options.store.saveQueue((q) => {
        const retry = q.items.filter((item) => item.refused);
        return {
          ...q,
          last: q.last + retry.length,
          items: [...q.items.filter((item) => !item.refused), ...retry.map(({ change }, i) => ({ no: q.last + i + 1, change }))],
        };
      });
    }
    if (this.base) this.show();
    await this.sync();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.unwatch?.();
    this.unwatch = null;
  }

  /** Selesai begitu perubahannya aman di perangkat; pengiriman ke cloud berjalan sendiri. */
  async commit(changes: Change[]): Promise<void> {
    if (!changes.length) return;
    await this.loaded;
    this.queue = await this.options.store.saveQueue((q) => ({
      ...q,
      last: q.last + changes.length,
      items: [...q.items, ...changes.map((change, i) => ({ no: q.last + i + 1, change }))],
    }));
    this.show();
    this.options.onStored?.();
    void this.sync();
  }

  /** Tab lain menyimpan sesuatu */
  async reload(): Promise<void> {
    await this.load();
    if (this.base) this.show();
  }

  /** Menghapus salinan di perangkat saat pengguna keluar. false bila masih ada yang belum terkirim. */
  async leave(): Promise<boolean> {
    await this.loaded;
    if (this.queue.items.length) return false;
    this.stop();
    await this.running?.catch(() => {});
    await this.options.store.clear();
    return true;
  }

  view(): SyncView {
    const { base } = this;
    const { items } = this.queue;
    if (!this.shown || this.shown.base !== base || this.shown.items !== items) {
      const from = base?.data ?? { ...noDocs(), wealth: emptyHead().wealth };
      this.shown = { base, items, data: items.length ? applyChanges(from, items.map((q) => q.change)) : from };
    }
    let profile = base?.profile ?? null;
    for (const { change } of items) if (profile && change.do === 'rename') profile = { ...profile, username: change.username };
    return {
      ready: base !== null,
      data: this.shown.data,
      profile,
      pending: this.sendable().length,
      refused: items.filter((q) => q.refused).length,
      problem: this.problem,
      wealthSynced: !this.legacy && (base === null || base.cursor !== null),
    };
  }

  /** Menyamakan dengan cloud sekarang. Panggilan selama proses berjalan digabung menjadi satu putaran lagi. */
  sync(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    clearTimeout(this.timer);
    this.running = (async () => {
      do {
        this.again = false;
        await this.round();
      } while (this.again && !this.stopped && !this.problem);
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /* ---------- Bagian dalam ---------- */

  private async load() {
    const { base, queue } = await this.options.store.load();
    if (base?.stamp !== this.base?.stamp || !base) this.base = base;
    const mine = this.queue.items;
    const unchanged = queue.items.length === mine.length && queue.items.every((q, i) => q.no === mine[i].no && q.refused === mine[i].refused);
    this.queue = unchanged ? { ...queue, items: mine } : queue;
  }

  private show() {
    if (!this.stopped) this.options.onView(this.view());
  }

  /** Dengan aturan Firestore lama, perubahan daftar akun menunggu di perangkat sampai aturannya terbit. */
  private sendable(): Queued[] {
    return this.queue.items.filter((q) => !q.refused && (!this.legacy || isDocChange(q.change)));
  }

  private async round() {
    try {
      if (this.options.online && !this.options.online()) throw new CloudError('offline');
      const cloud = await this.connect();
      const lock = this.options.lock ?? ((job) => job());
      await lock(async () => {
        // Tab lain mungkin sudah menyamakan lebih dulu
        await this.load();
        await this.exchange(cloud);
      });
      this.problem = null;
      this.attempt = 0;
    } catch (err) {
      this.problem = problemOf(err);
      if (!(err instanceof CloudError)) console.error('sinkronisasi', err);
      const wait = this.options.retryAfter === undefined ? waitBefore : this.options.retryAfter;
      if (wait && !this.stopped) this.timer = setTimeout(() => void this.sync(), wait(this.attempt++, this.problem));
    }
    this.show();
  }

  private connect(): Promise<Cloud> {
    this.connection ??= this.options
      .cloud()
      .then((cloud) => {
        if (!this.stopped) this.watch(cloud);
        return cloud;
      })
      .catch((err) => {
        this.connection = null;
        throw err instanceof CloudError ? err : new CloudError('offline');
      });
    return this.connection;
  }

  private watch(cloud: Cloud) {
    this.unwatch?.();
    this.unwatch = cloud.watch(
      (head) => {
        this.seen = head;
        if (this.problem || !atCursor(head.log, this.base?.cursor ?? null)) void this.sync();
      },
      (err) => {
        this.unwatch = null;
        if (err.problem === 'denied' || this.stopped) return;
        // Yang ditolak ditangani saat membaca; selain itu sambungannya dibuat lagi
        this.connection = null;
        if (this.options.retryAfter === null) return;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.sync(), 60_000);
      }
    );
  }

  private async exchange(cloud: Cloud) {
    let size = BATCH;
    let reread = false;
    const seen = this.seen;
    this.seen = null;
    const cursor = this.base?.cursor;
    if (!cursor) {
      if (!this.legacy) await this.readAll(cloud);
    } else if (seen && !atCursor(seen.log, cursor) && !(seen.log?.key === cursor.key && seen.log.n < cursor.n)) {
      await this.pull(cloud, seen);
    }

    for (let tries = 0; ; ) {
      const batch = this.sendable().slice(0, size);
      if (this.stopped) return;
      if (!batch.length) break;
      try {
        if (await this.push(cloud, batch)) tries = 0;
        else if (++tries > TRIES) throw new CloudError('busy');
      } catch (err) {
        if (problemOf(err) !== 'denied') throw err;
        // Salinan di perangkat mungkin tidak cocok lagi dengan cloud, jadi dibaca ulang dulu
        if (!reread) {
          reread = true;
          await this.readAll(cloud);
        } else if (size > 1) {
          size = 1;
        } else {
          const { no } = batch[0];
          this.queue = await this.options.store.saveQueue((q) => ({
            ...q,
            items: q.items.map((item) => (item.no === no ? { ...item, refused: true } : item)),
          }));
        }
      }
    }
    await this.verify(cloud);
  }

  /** true bila terkirim, false bila cloud lebih baru dan perubahannya harus dihitung ulang. */
  private async push(cloud: Cloud, wanted: Queued[]): Promise<boolean> {
    const base = this.base!;
    if (this.legacy) {
      const data = applyChanges(base.data, wanted.map((q) => q.change));
      const writes = docWrites(base.data, data);
      for (let i = 0; i < writes.length; i += WRITES_MAX) await cloud.write(writes.slice(i, i + WRITES_MAX));
      const sent = new Set(wanted.map((q) => q.no));
      await this.settle({ ...base, data }, (q) => !sent.has(q.no));
      return true;
    }

    let batch = wanted;
    let data = base.data;
    const { head, written } = await cloud.transact((now) => {
      if (!now.log || !atCursor(now.log, base.cursor)) return null;
      const start: UserData = { ...base.data, wealth: now.wealth };
      batch = wanted;
      let writes: DocWrite[];
      for (;;) {
        data = applyChanges(start, batch.map((q) => q.change));
        writes = docWrites(start, data);
        if (writes.length <= WRITES_MAX || batch.length === 1) break;
        batch = batch.slice(0, Math.ceil(batch.length / 2));
      }
      const renamed = batch.map((q) => q.change).findLast((c) => c.do === 'rename');
      return {
        head: {
          ...now,
          wealth: data.wealth,
          username: renamed?.do === 'rename' ? renamed.username : now.username,
          log: extendLog(now.log, this.queue.device, batch[batch.length - 1].no, writes),
        },
        writes,
      };
    });
    if (!written) {
      await this.pull(cloud, head);
      return false;
    }
    await this.adopt(head, data);
    return true;
  }

  /** Mengambil perubahan dari perangkat lain. */
  private async pull(cloud: Cloud, head: Head) {
    const base = this.base!;
    const touched = head.log && base.cursor ? touchedSince(head.log, base.cursor) : null;
    if (!touched) return this.readAll(cloud);
    const found = touched.read.length ? await cloud.readSome(touched.read) : noDocs();
    await this.adopt(head, { ...mergeDocs(base.data, touched, found), wealth: head.wealth });
  }

  private async readAll(cloud: Cloud) {
    const first = !this.base;
    let head: Head | null = null;
    let savedAt = 0;
    try {
      // Daftar perubahan dibuat lebih dulu, supaya yang ditulis perangkat lain selama pembacaan ini tidak terlewat
      ({ head } = await cloud.transact((now) => {
        savedAt = now.savedAt;
        return now.log ? null : { head: { ...now, log: newLog(this.options.makeKey()) }, writes: [] };
      }));
      this.legacy = false;
    } catch (err) {
      if (problemOf(err) !== 'denied') throw err;
      this.legacy = true;
    }
    const [docs, profile] = await Promise.all([cloud.readAll(), this.base?.profile ?? cloud.profile()]);
    const data = { ...docs, wealth: head?.wealth ?? this.base?.data.wealth ?? emptyHead().wealth };
    this.base = { data, cursor: null, profile, checkedOn: this.options.today(), stamp: '' };
    const inherited = first ? (this.options.inherit?.(savedAt) ?? []) : [];
    if (head) await this.adopt(head, data, inherited);
    else await this.settle(this.base, () => true, inherited);
  }

  private adopt(head: Head, data: UserData, inherited?: Change[]) {
    const log = head.log!;
    const received = receivedFrom(log, this.queue.device);
    const base = this.base!;
    const profile = head.username === null ? base.profile : { ...base.profile, username: head.username };
    return this.settle({ ...base, data, profile, cursor: cursorOf(log) }, (q) => !!q.refused || q.no > received, inherited);
  }

  private async settle(next: Base, keep: (q: Queued) => boolean, inherited: Change[] = []) {
    const base = { ...next, stamp: this.options.makeKey() };
    this.queue = await this.options.store.saveBase(base, (q) => {
      const items = q.items.filter(keep);
      if (!inherited.length) return { ...q, items };
      // Diterapkan sebelum yang baru dicatat, jadi semuanya diberi nomor baru
      const all = [...inherited.map((change) => ({ change })), ...items];
      return { ...q, last: q.last + all.length, items: all.map((item, i) => ({ ...item, no: q.last + i + 1 })) };
    });
    this.base = base;
    this.show();
    this.options.onStored?.();
  }

  /** Sekali sehari jumlah dokumennya dicocokkan, untuk menangkap yang ditulis versi lama aplikasi. */
  private async verify(cloud: Cloud) {
    const base = this.base!;
    const today = this.options.today();
    if (this.legacy || base.checkedOn === today) return;
    const counts = await cloud.count();
    if (KINDS.some((kind) => counts[kind] !== base.data[kind].length)) await this.readAll(cloud);
    else await this.settle({ ...base, checkedOn: today }, () => true);
  }
}
