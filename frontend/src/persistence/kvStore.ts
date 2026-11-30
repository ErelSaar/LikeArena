// Minimal promise-based key/value store on IndexedDB. IndexedDB (unlike
// localStorage) can hold large models and FileSystemFileHandle objects, which
// is what lets "Recent Files" and crash recovery reopen the real file on disk.
// Every function is a silent no-op where IndexedDB is unavailable.

const DB_NAME = 'likearena';
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}

function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  const db = openDb();
  if (!db) return Promise.resolve(undefined);
  return db.then(d => new Promise<T | undefined>((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result as T);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export function kvGet<T>(key: string): Promise<T | undefined> {
  return run<T>('readonly', s => s.get(key)).catch(() => undefined);
}

export function kvSet(key: string, value: unknown): Promise<void> {
  return run<void>('readwrite', s => s.put(value, key)).then(() => undefined);
}

export function kvDelete(key: string): Promise<void> {
  return run<void>('readwrite', s => s.delete(key)).then(() => undefined).catch(() => undefined);
}
