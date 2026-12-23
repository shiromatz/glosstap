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
  let key: CryptoKey | undefined = await access('keys', 'readonly', store => store.get('library'));
  const rows: Array<Bookmark | Sealed> = await access('bookmarks', 'readonly', store => store.getAll());
  if (!key) {
    if (rows.some(row => 'encrypted' in row)) throw new UnreadableLibrary('Missing library key');
    key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await access('keys', 'readwrite', store => store.add(key, 'library'));
  }
  // Prepare the entire migration before opening the write transaction. Never replace
  // changed records, revive deleted ones, or discard entries over the current limit.
  const original = rows.filter((row): row is Bookmark => !('encrypted' in row));
  if (original.length) {
    const converted = await Promise.all(original.map(row => seal(key, row)));
    await transaction('bookmarks', 'readwrite', store => {
      for (const [i, row] of original.entries()) {
        const existing = store.get(row.id);
        existing.onsuccess = () => {
          if (JSON.stringify(existing.result) !== JSON.stringify(row)) store.transaction.abort();
          else store.put(converted[i], row.id);
        };
      }
    });
  }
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

export async function allBookmarks(): Promise<Bookmark[]> {
  const key = await prepareBookmarks();
  const rows: Sealed[] = await access('bookmarks', 'readonly', store => store.getAll());
  try {
    const items = await Promise.all(rows.map(row => unseal(key, row)));
    return items.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    ready = undefined;
    throw new UnreadableLibrary('Cannot decrypt bookmarks');
  }
}

// Only decryption failures qualify for recovery. A temporary database error
// should never suggest erasing a library.
export async function readLibrary() {
  try {
    return await allBookmarks();
  } catch (error) {
    if (!(error instanceof UnreadableLibrary)) throw error;
    return { unreadableIds: await access('bookmarks', 'readonly', store => store.getAllKeys()) };
  }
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
