import { hardLimit, type Bookmark, type SaveResult } from '../core/bookmarks.ts';
import { access, transaction } from './database.ts';

class UnreadableLibrary extends Error {}

type Sealed = { id: string; iv: Uint8Array<ArrayBuffer>; encrypted: ArrayBuffer };
const encoder = new TextEncoder();
const decoder = new TextDecoder();
let ready: Promise<CryptoKey> | undefined;

async function seal(key: CryptoKey, item: Bookmark): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(item.id) }, key, encoder.encode(JSON.stringify(item)));
  return { id: item.id, iv, encrypted };
}

async function unseal(key: CryptoKey, item: Sealed): Promise<Bookmark> {
  const bytes = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: item.iv, additionalData: encoder.encode(item.id) }, key, item.encrypted);
  const entry = JSON.parse(decoder.decode(bytes));
  if (entry.id !== item.id) throw new Error('Invalid bookmark');
  return entry;
}

async function initialize() {
  const existingKey: CryptoKey | undefined = await access('keys', 'readonly', store => store.get('library'));
  if (existingKey) return existingKey;
  const rows: Array<Bookmark | Sealed> = await access('bookmarks', 'readonly', store => store.getAll());
  if (rows.some(row => 'encrypted' in row)) throw new UnreadableLibrary('Missing library key');
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const original = rows.filter((row): row is Bookmark => !('encrypted' in row));
  const converted = await Promise.all(original.map(row => seal(key, row)));
  // Commit the new key and all sealed rows together. A failed transaction can be retried.
  await transaction('bookmarks', 'readwrite', store => {
    store.transaction.objectStore('keys').add(key, 'library');
    for (const [i, row] of original.entries()) {
      const existing = store.get(row.id);
      existing.onsuccess = () => {
        if (JSON.stringify(existing.result) !== JSON.stringify(row)) store.transaction.abort();
        else store.put(converted[i], row.id);
      };
    }
  });
  return key;
}

export function prepareBookmarks() {
  return ready ??= initialize().catch(error => { ready = undefined; throw error; });
}

export async function addBookmark(item: Bookmark): Promise<SaveResult> {
  const row = await seal(await prepareBookmarks(), item);
  let result!: SaveResult;
  await transaction('bookmarks', 'readwrite', store => {
    const count = store.count();
    count.onsuccess = () => {
      const saved = count.result < hardLimit;
      if (saved) store.add(row, row.id);
      result = { saved, count: count.result + Number(saved) };
    };
  });
  return result;
}

export function bookmarkIds(): Promise<string[]> {
  return access('bookmarks', 'readonly', store => store.getAllKeys()).then(ids => ids.map(String));
}

export async function readLibrary(ids: string[]) {
  const key = await prepareBookmarks().catch(error => {
    if (!(error instanceof UnreadableLibrary)) throw error;
    return null;
  });
  const reads: IDBRequest<Sealed | undefined>[] = [];
  await transaction('bookmarks', 'readonly', store => {
    for (const id of ids) reads.push(store.get(id));
  });
  const items: Bookmark[] = [];
  const unreadableIds: string[] = [];
  await Promise.all(reads.map(async (read, i) => {
    const row = read.result;
    if (!row) return; // Deleted in another tab since the ID snapshot.
    try {
      if (!key || row.id !== ids[i]) throw new UnreadableLibrary();
      items.push(await unseal(key, row));
    } catch {
      unreadableIds.push(ids[i]);
    }
  }));
  return { items, unreadableIds };
}

export async function deleteBookmark(id: string) {
  await prepareBookmarks();
  await access('bookmarks', 'readwrite', store => store.delete(id));
}

export async function clearBookmarks(ids: string[]) {
  const confirmed = new Set(ids);
  let deleted = false;
  await transaction('bookmarks', 'readwrite', store => {
    const keys = store.getAllKeys();
    keys.onsuccess = () => {
      if (keys.result.length !== confirmed.size || keys.result.some(id => !confirmed.has(String(id)))) return;
      store.clear();
      store.transaction.objectStore('keys').delete('library');
      deleted = true;
    };
  });
  if (deleted) ready = undefined;
  return deleted;
}
