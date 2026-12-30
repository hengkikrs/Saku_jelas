import type { Base, DeviceStore, Queue } from './sync';

/**
 * Salinan catatan akun Google di perangkat ini, dan perubahan yang belum terkirim. Dipisah dari basis data
 * foto supaya tab dengan versi lama aplikasi tidak menahan pembuatannya.
 */
const DB_NAME = 'cuanchill-akun';
const STORE = 'isi';

let opened: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => (opened = null);
      db.onversionchange = () => {
        db.close();
        opened = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Penyimpanan sedang dipakai tab lain.'));
  }).catch((err) => {
    opened = null;
    throw err;
  });
  return opened;
}

/** Membaca lalu menulis dalam satu transaksi, jadi dua tab tidak saling menimpa. */
async function run<T>(action: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    let result: T;
    const tx = db.transaction(STORE, 'readwrite');
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
    action(tx.objectStore(STORE), (value) => (result = value));
  });
}

const makeDevice = () => crypto.randomUUID().slice(0, 13);
const emptyQueue = (): Queue => ({ device: makeDevice(), last: 0, items: [] });

/** Dipakai saat browser memblokir penyimpanannya: isinya bertahan sampai halaman ditutup. */
export function memoryStore(): DeviceStore {
  let base: Base | null = null;
  let queue = emptyQueue();
  return {
    load: async () => ({ base, queue }),
    saveQueue: async (change) => (queue = change(queue)),
    saveBase: async (next, change) => {
      base = next;
      return (queue = change(queue));
    },
    clear: async () => {
      base = null;
      queue = emptyQueue();
    },
  };
}

export interface BrowserStore extends DeviceStore {
  /** false bila perubahan yang belum terkirim hilang saat halaman ditutup */
  lasting: () => boolean;
}

export function browserStore(uid: string): BrowserStore {
  const baseKey = `${uid}/isi`;
  const queueKey = `${uid}/antrean`;
  let spare: DeviceStore | null = null;
  let known: { base: Base | null; queue: Queue } | null = null;

  /** Sekali penyimpanannya gagal, sisanya disimpan di memori mulai dari isi yang terakhir diketahui. */
  const safely = async <T>(job: () => Promise<T>, instead: (store: DeviceStore) => Promise<T>): Promise<T> => {
    if (!spare) {
      try {
        return await job();
      } catch (err) {
        console.error('penyimpanan perangkat', err);
        spare = memoryStore();
        const last = known;
        if (last?.base) await spare.saveBase(last.base, () => last.queue);
        else if (last) await spare.saveQueue(() => last.queue);
      }
    }
    return instead(spare);
  };

  const store: DeviceStore = {
    load: () =>
      safely(
        () =>
          run<{ base: Base | null; queue: Queue }>((s, done) => {
            const base = s.get(baseKey);
            const queue = s.get(queueKey);
            queue.onsuccess = () => {
              const saved = (queue.result as Queue | undefined) ?? emptyQueue();
              if (!queue.result) s.put(saved, queueKey);
              done({ base: (base.result as Base | undefined) ?? null, queue: saved });
            };
          }),
        (s) => s.load()
      ),
    saveQueue: (change) =>
      safely(
        () =>
          run<Queue>((s, done) => {
            const request = s.get(queueKey);
            request.onsuccess = () => {
              const next = change((request.result as Queue | undefined) ?? emptyQueue());
              s.put(next, queueKey);
              done(next);
            };
          }),
        (s) => s.saveQueue(change)
      ),
    saveBase: (base, change) =>
      safely(
        () =>
          run<Queue>((s, done) => {
            const request = s.get(queueKey);
            request.onsuccess = () => {
              const next = change((request.result as Queue | undefined) ?? emptyQueue());
              s.put(next, queueKey);
              s.put(base, baseKey);
              done(next);
            };
          }),
        (s) => s.saveBase(base, change)
      ),
    clear: () =>
      safely(
        () =>
          run<void>((s) => {
            s.delete(baseKey);
            s.delete(queueKey);
          }),
        (s) => s.clear()
      ),
  };

  return {
    load: async () => (known = await store.load()),
    saveQueue: async (change) => {
      const queue = await store.saveQueue(change);
      known = { base: known?.base ?? null, queue };
      return queue;
    },
    saveBase: async (base, change) => {
      const queue = await store.saveBase(base, change);
      known = { base, queue };
      return queue;
    },
    clear: store.clear,
    lasting: () => spare === null,
  };
}
