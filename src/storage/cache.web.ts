// Web/PC cache: IndexedDB (localStorage is too small for big playlists and guides).
const DB = 'lineup-cache';
const STORE = 'blobs';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

export async function saveJson(name: string, value: unknown): Promise<void> {
  await run('readwrite', (s) => s.put(JSON.stringify(value), name));
}

export async function loadJson<T>(name: string): Promise<T | null> {
  try {
    const text = await run<string | undefined>('readonly', (s) => s.get(name));
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

export async function removeJson(name: string): Promise<void> {
  try {
    await run('readwrite', (s) => s.delete(name));
  } catch {
    // ignore
  }
}

export async function clearCache(): Promise<void> {
  try {
    await run('readwrite', (s) => s.clear());
  } catch {
    // ignore
  }
}
