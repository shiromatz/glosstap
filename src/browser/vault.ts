import { consentVersion, isProvider, validModel, type Connection, type Provider } from '../settings/preferences.ts';
import { access, StorageError } from './database.ts';

type StoredKey = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; encrypted: ArrayBuffer };
type Entry = StoredKey & Connection;
const slot = 'active';

function active(): Promise<Entry | undefined> {
  return access('credentials', 'readonly', store => store.get(slot));
}

function metadata({ id, provider, model, fast, consent }: Entry): Connection {
  if (!isProvider(provider) || !validModel(model) || !id) throw new StorageError('Invalid connection');
  return { id, provider, model, fast, consent };
}

function put(entry: Entry) {
  return access('credentials', 'readwrite', store => store.put(entry, slot));
}

export async function account() {
  const entry = await active();
  const unsupported = !!entry && !isProvider(entry.provider);
  return { connection: entry && !unsupported ? metadata(entry) : null, unsupported };
}

export async function replaceKey(provider: Provider, model: string, secret: string) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(secret));
  const entry = { id: crypto.randomUUID(), consent: consentVersion, provider, model, fast: false, key, iv, encrypted };
  await put(entry);
  return metadata(entry);
}

export async function deleteKey() {
  await access('credentials', 'readwrite', store => store.delete(slot));
}

export async function updateConnection(connection: Connection) {
  const entry = await active();
  if (!entry || entry.id !== connection.id || entry.provider !== connection.provider) throw new Error('Key changed');
  await put({ ...entry, ...connection });
}

export async function readKey(connection: Connection) {
  const entry = await active();
  if (!entry || entry.id !== connection.id || entry.provider !== connection.provider) return null;
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: entry.iv }, entry.key, entry.encrypted);
  return new TextDecoder().decode(bytes);
}
