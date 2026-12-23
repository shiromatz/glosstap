export class StorageError extends Error {}

export function storageFailure(cause: unknown): never {
  throw new StorageError('Local storage operation failed', { cause });
}

type Table = 'credentials' | 'bookmarks' | 'keys';

export async function transaction(table: Table, mode: IDBTransactionMode, work: (store: IDBObjectStore) => void) {
  const credentials = table === 'credentials';
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(credentials ? 'glosstap' : 'glosstap-bookmarks', credentials ? 1 : 2);
    open.onupgradeneeded = () => {
      const names = credentials ? ['credentials'] : ['bookmarks', 'keys'];
      for (const name of names) if (!open.result.objectStoreNames.contains(name)) open.result.createObjectStore(name);
    };
    let blocked = false;
    open.onblocked = () => { blocked = true; reject(new Error('Close other extension pages and retry')); };
    open.onsuccess = () => {
      const database = open.result;
      if (blocked) { database.close(); return; }
      database.onversionchange = () => database.close();
      resolve(database);
    };
    open.onerror = () => reject(open.error);
  }).catch(storageFailure);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(table === 'bookmarks' && mode === 'readwrite' ? ['bookmarks', 'keys'] : table, mode);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(new StorageError('Storage transaction cancelled', { cause: tx.error }));
      try { work(tx.objectStore(table)); }
      catch (error) { tx.abort(); reject(error); }
    });
  } catch (error) {
    // IndexedDB can also throw synchronously. Do not label application exceptions as storage failures.
    if (error instanceof DOMException) storageFailure(error);
    throw error;
  } finally {
    db.close();
  }
}

export async function access<T>(table: Table, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  let request!: IDBRequest<T>;
  await transaction(table, mode, store => { request = action(store); });
  return request.result;
}
