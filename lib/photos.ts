/**
 * Foto catatan disimpan di IndexedDB perangkat ini, satu foto per transaksi.
 * Aturan Firestore menolak kolom baru, jadi fotonya tidak ikut ke akun.
 */
const DB_NAME = 'cuanchill';
const STORE = 'foto';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Penyimpanan foto sedang dipakai tab lain.'));
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function listPhotoIds(): Promise<string[]> {
  try {
    return (await run('readonly', (s) => s.getAllKeys())).map(String);
  } catch {
    return [];
  }
}

const urls = new Map<string, Promise<string | null>>();

function forget(id: string) {
  void urls.get(id)?.then((url) => url && URL.revokeObjectURL(url));
  urls.delete(id);
}

export async function putPhoto(id: string, photo: Blob): Promise<void> {
  await run('readwrite', (s) => s.put(photo, id));
  forget(id);
}

export async function removePhoto(id: string): Promise<void> {
  await run('readwrite', (s) => s.delete(id));
  forget(id);
}

/** URL sementara untuk <img>; dipakai ulang sampai fotonya diganti atau dihapus. */
export function photoUrl(id: string): Promise<string | null> {
  let url = urls.get(id);
  if (!url) {
    url = run<Blob | undefined>('readonly', (s) => s.get(id)).then(
      (blob) => (blob ? URL.createObjectURL(blob) : null),
      () => null
    );
    urls.set(id, url);
  }
  return url;
}

/** Isi foto sebagai data URL, untuk berkas cadangan. */
export async function photoToUrl(id: string): Promise<string | null> {
  const blob = await run<Blob | undefined>('readonly', (s) => s.get(id)).catch(() => undefined);
  if (!blob) return null;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

export function urlToPhoto(url: string): Blob {
  const [head, body] = url.split(',');
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: head.slice(5, head.indexOf(';')) });
}

export interface ShrinkOptions {
  maxSide: number;
  maxPixels: number;
  quality: number;
}

const FOR_ALBUM: ShrinkOptions = { maxSide: 1280, maxPixels: Infinity, quality: 0.82 };

/** Mengecilkan foto kamera (sering 5 MB lebih) menjadi beberapa ratus KB. */
export async function shrinkPhoto(file: Blob, { maxSide, maxPixels, quality }: ShrinkOptions = FOR_ALBUM): Promise<Blob> {
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    const scale = Math.min(1, maxSide / Math.max(width, height), Math.sqrt(maxPixels / (width * height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Kanvas tidak tersedia.');
    // Latar putih supaya PNG tembus pandang tidak menjadi hitam di JPEG
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('Foto tidak bisa diproses.');
    return blob;
  } finally {
    URL.revokeObjectURL(source);
  }
}
