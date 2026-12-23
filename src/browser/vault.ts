import { consentVersion, defaultModels, isProvider, validModel, type Connection, type Provider } from '../settings/preferences.ts';
import { access, StorageError, storageFailure } from './database.ts';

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

// One worker serializes all changes. Queue every write before leaving the transaction.
async function put(entry: Entry, legacy: Provider[] = []) {
  await access('credentials', 'readwrite', store => {
    const write = store.put(entry, slot);
    for (const provider of legacy) store.delete(provider);
    return write;
  });
}

export async function migrate(provider: Provider, legacy: Provider[]) {
  const old: StoredKey | undefined = await access('credentials', 'readonly', store => store.get(provider));
  if (!old || !legacy.includes(provider)) throw new StorageError('Missing legacy key');
  const prefs = await chrome.storage.local.get(['models', 'fast']).catch(storageFailure);
  const model = (prefs.models as Partial<Record<Provider, unknown>> | undefined)?.[provider];
  const entry: Entry = {
    ...old, id: crypto.randomUUID(), provider, model: validModel(model) ? model : defaultModels[provider],
    fast: provider === 'openai' && prefs.fast === true,
  };
  await put(entry, legacy);
  // The singleton is authoritative even if Chrome exits before the old preferences are removed.
  await chrome.storage.local.remove(['provider', 'models', 'fast']).catch(() => {});
  return metadata(entry);
}

export async function account(): Promise<{ connection: Connection | null; legacy: Provider[] }> {
  const entry = await active();
  if (entry) return { connection: metadata(entry), legacy: [] };
  const keys = await access('credentials', 'readonly', store => store.getAllKeys());
  const legacy = keys.filter(isProvider);
  if (legacy.length === 1) return { connection: await migrate(legacy[0], legacy), legacy: [] };
  if (legacy.length > 1) {
    const { provider } = await chrome.storage.local.get('provider').catch(storageFailure);
    if (isProvider(provider) && legacy.includes(provider)) {
      legacy.splice(legacy.indexOf(provider), 1);
      legacy.unshift(provider);
    }
  }
  return { connection: null, legacy };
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
