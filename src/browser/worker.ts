import { record, validTarget, type Kind } from '../core/text.ts';
import { availableLanguages, isEnglish, languageTag, uiLocale } from '../i18n/languages.ts';
import { messages } from '../i18n/messages.ts';
import type { Result } from '../core/reading.ts';
import { bookmarkFrom, type SaveResult } from '../core/bookmarks.ts';
import { addBookmark, readLibrary, clearBookmarks, deleteBookmark, prepareBookmarks } from './bookmarks.ts';
import { consentVersion, providers, isProvider, origins, validModel, validSecret } from '../settings/preferences.ts';
import { account, deleteKey, migrate, readKey, replaceKey, updateConnection } from './vault.ts';
import { usageFor, serial, save, type Page, type Session } from './session.ts';
import { StorageError, storageFailure } from './database.ts';
import { request, type Outcome } from './api.ts';

const ui = () => chrome.i18n.getUILanguage();
const locale = uiLocale(ui());
const t = messages(locale);
const optionsURL = chrome.runtime.getURL('options.html');
const stopped = { error: 'stopped' } as const;
const http = (url?: string) => !!url && /^https?:\/\//.test(url);
let unreadable = false;
let pending: { controller: AbortController; token: string; requestId: number; kind: Kind } | undefined;

function cancelPending(token?: string) {
  if (!pending || (token && pending.token !== token)) return;
  pending.controller.abort();
  pending = undefined;
}

async function removeUnusedGrants() {
  const { connection } = await account();
  for (const provider of providers) {
    if (provider !== connection?.provider && await chrome.permissions.contains(origins(provider))) {
      await chrome.permissions.remove(origins(provider));
    }
  }
}

async function answerLanguage() {
  const { language } = await chrome.storage.local.get({ language: 'browser' }).catch(storageFailure);
  return language as string;
}

function effective(language: string) {
  return languageTag(language === 'browser' ? ui() : language);
}

async function notify(tabId: number, page: Page, type: string, fields: object = {}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      chrome.tabs.sendMessage(tabId, { type, token: page.token, ...fields },
        { documentId: page.documentId }).catch(() => false),
      new Promise<false>(resolve => { timer = setTimeout(() => resolve(false), 1500); }),
    ]);
  } finally { clearTimeout(timer); }
}

async function badge(tabId: number, value: '' | 'ON' | '!') {
  const title = value === 'ON' ? t.disable : value === '!' ? t.unsupported : t.enable;
  await Promise.all([
    chrome.action.setBadgeText({ tabId, text: value }),
    chrome.action.setTitle({ tabId, title }),
    chrome.action.setBadgeBackgroundColor({ tabId, color: value === '!' ? '#A24821' : '#106953' }),
  ]).catch(() => undefined);
}

async function disable(state: Session, tab: number, closed = false) {
  const page = state.pages[tab];
  if (!page) return;
  cancelPending(page.token);
  delete state.pages[tab];
  await save(state);
  if (!closed) await Promise.all([notify(tab, page, 'stop'), badge(tab, '')]);
}

async function resetPanels(state: Session, remove = false) {
  cancelPending();
  const english = !remove && isEnglish(effective(await answerLanguage()) ?? '');
  const tabs = Object.keys(state.pages).map(Number);
  const updates = tabs.map(tab => {
    const page = state.pages[tab];
    if (remove) delete state.pages[tab];
    else state.pages[tab] = { ...page, token: crypto.randomUUID() };
    return { tab, page };
  });
  await save(state);
  await Promise.all(updates.map(async ({ tab, page }) => {
    if (remove) {
      await Promise.all([notify(tab, page, 'stop'), badge(tab, '')]);
    } else {
      const next = state.pages[tab].token;
      if (!await notify(tab, page, 'reset', { next, english })) await disable(state, tab);
    }
  }));
}

async function toggle(state: Session, tab: chrome.tabs.Tab) {
  if (tab.id == null) return;
  const id = tab.id;
  if (state.pages[id]) return disable(state, id);
  const { connection } = await account();
  if (connection?.consent !== consentVersion || unreadable || !await chrome.permissions.contains(origins(connection.provider))) {
    return chrome.runtime.openOptionsPage();
  }
  if (!http(tab.url)) return badge(id, '!');
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: id, frameIds: [0] }, files: ['content.js'],
    });
    const documentId = injection?.documentId;
    if (!documentId || (await chrome.tabs.get(id)).url !== tab.url) return badge(id, '!');
    const page = { documentId, token: crypto.randomUUID() };
    state.pages[id] = page;
    await save(state);
    if (!await notify(id, page, 'start', { locale, labels: t, english: isEnglish(effective(await answerLanguage()) ?? '') })) {
      await disable(state, id);
      return badge(id, '!');
    }
    await badge(id, 'ON');
  } catch {
    await disable(state, id);
    await badge(id, '!');
  }
}

async function settings(state: Session, msg: Record<string, unknown>) {
  if (msg.type === 'bookmarks') return readLibrary();
  if (msg.type === 'clearBookmarks') {
    if (!Array.isArray(msg.ids) || !msg.ids.length || !msg.ids.every(id => typeof id === 'string' && id.length === 36)) return false;
    return await clearBookmarks(msg.ids) || 'staleLibrary';
  }
  if (msg.type === 'deleteBookmark') {
    if (typeof msg.id !== 'string' || msg.id.length !== 36) return false;
    await deleteBookmark(msg.id);
    return true;
  }
  const { connection, legacy } = await account();
  // Stale settings tabs cannot overwrite or remove a different key.
  if (['key', 'model', 'fast', 'accept'].includes(String(msg.type)) && (legacy.length || msg.id !== (connection?.id ?? null))) {
    return 'changed';
  }
  switch (msg.type) {
    case 'status': {
      const { usd, unknown } = connection ? usageFor(state, connection.id) : { usd: 0, unknown: 0 };
      return { connection, legacy, language: await answerLanguage(), usd, unknown, unreadable, connected: !!state.connected,
        permitted: !!connection && await chrome.permissions.contains(origins(connection.provider)) };
    }
    case 'accept':
      if (!connection || msg.consent !== consentVersion) return false;
      if (!await chrome.permissions.contains(origins(connection.provider))) return 'permission';
      await updateConnection({ ...connection, consent: consentVersion });
      return true;
    case 'model':
      if (!connection || !validModel(msg.model)) return false;
      if (connection.model !== msg.model) {
        await updateConnection({ ...connection, model: msg.model, fast: false });
        delete state.connected;
        await resetPanels(state);
      }
      return true;
    case 'fast':
      if (!connection || connection.provider !== 'openai' || typeof msg.fast !== 'boolean') return false;
      await updateConnection({ ...connection, fast: msg.fast });
      return true;
    case 'keep':
    case 'key': {
      const { provider, model, secret } = msg;
      let next = null;
      if (msg.type === 'keep') {
        if (!isProvider(provider) || !legacy.includes(provider)) return 'changed';
        next = await migrate(provider, legacy);
      } else if (secret === null) {
        if (!connection) return false;
        await deleteKey();
      } else {
        if (msg.consent !== consentVersion || !isProvider(provider) || !validModel(model) || !validSecret(provider, secret)) return false;
        if (!await chrome.permissions.contains(origins(provider))) return 'permission';
        next = await replaceKey(provider, model, secret);
      }
      unreadable = false;
      delete state.connected;
      delete state.usage;
      if (next) usageFor(state, next.id);
      await resetPanels(state, true);
      return true;
    }
    case 'language': {
      const { language } = msg;
      if (typeof language !== 'string' || (language !== 'browser' && !availableLanguages(ui()).includes(language))) return false;
      const before = await answerLanguage();
      await chrome.storage.local.set({ language }).catch(storageFailure);
      if (effective(before) !== effective(language)) await resetPanels(state);
      return true;
    }
    default: return false;
  }
}

function finish(outcome: Outcome, tab: number, page: Page, id: string) {
  return serial(async state => {
    if (state.usage?.id !== id) return stopped;
    const current = state.pages[tab]?.token === page.token;
    if (current && 'answer' in outcome.result) state.connected = true;
    if (outcome.usd !== null) {
      const usage = state.usage;
      usage.unknown--;
      usage.usd += outcome.usd;
    }
    if (outcome.usd !== null || (current && 'answer' in outcome.result)) await save(state);
    return current ? outcome.result : stopped;
  });
}

type Reply = Result | { network: Promise<Result> } | SaveResult;
async function lookup(state: Session, tab: number, page: Page, msg: Record<string, unknown>, deadline: number): Promise<Reply> {
  const { target, requestId } = msg;
  const kind = msg.kind as Kind;
  if (Object.keys(msg).length !== 5 || typeof requestId !== 'number' || !Number.isSafeInteger(requestId) || !validTarget(target, kind)) return { error: 'position' };
  const { connection } = await account();
  if (connection?.consent !== consentVersion) return { error: 'noKey' };
  const language = effective(await answerLanguage());
  if (!language) return { error: 'language' };
  const { id, provider } = connection;
  // The content script shares a repeated word's request. A new lookup from this page
  // can supersede a dismissed word, but never take over a different page's request.
  if ((pending && (pending.kind !== 'word' || pending.token !== page.token)) || deadline - Date.now() < 1000) return { error: 'busy' };
  if (!await chrome.permissions.contains(origins(provider))) return { error: 'permission' };
  const secret = await readKey(connection).catch(() => { unreadable = true; return null; });
  if (!secret) return { error: 'noKey' };
  if (!validSecret(provider, secret)) return { error: 'auth' };
  // Reserve the unknown charge before dispatch so worker termination is visible.
  const usage = usageFor(state, id);
  usage.unknown++;
  await save(state);
  const confirmed = await notify(tab, page, 'confirm', { requestId });
  const remaining = deadline - Date.now();
  if (!confirmed || remaining < 1000) {
    usage.unknown--;
    await save(state);
    return { error: confirmed ? 'busy' : 'cancelled' };
  }
  const controller = new AbortController();
  pending?.controller.abort();
  pending = { controller, token: page.token, requestId, kind };
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(remaining)]);
  const network = request(secret, target, kind, language, connection, signal)
    .then(outcome => finish(outcome, tab, page, id))
    .finally(() => {
      if (pending?.controller === controller) pending = undefined;
    });
  return { network };
}

function dispatch(message: unknown, sender: chrome.runtime.MessageSender) {
  if (sender.id !== chrome.runtime.id || !record(message) || sender.frameId !== 0) return false;
  if (sender.url?.split('#')[0] === optionsURL) {
    // Reject old options before reading credentials or making any changes.
    if (message.type !== 'settings' || message.build !== GLOSSTAP_BUILD) return { error: 'versionMismatch' };
    const { request } = message;
    if (!record(request)) return { error: 'settingsFailed' };
    return serial(async state => {
      const result = await settings(state, request);
      if (['key', 'keep', 'accept'].includes(String(request.type))) await removeUnusedGrants();
      return { result };
    }).catch(error => ({ error: error instanceof StorageError ? 'storage' : 'settingsFailed' }));
  }
  const tab = sender.tab?.id;
  if (tab == null || !sender.documentId || !http(sender.url)) return false;
  const deadline = Date.now() + 25000;
  return serial(async (state): Promise<Reply | boolean> => {
    const page = state.pages[tab];
    if (!page || page.documentId !== sender.documentId || message.token !== page.token) return stopped;
    if (message.type === 'leave') {
      await disable(state, tab);
      return stopped;
    }
    if (message.type === 'cancelHold') {
      if (pending?.kind === 'sentence' && pending.requestId === message.requestId) cancelPending(page.token);
      return true;
    }
    if (message.type === 'options') {
      if (message.library === true) await chrome.tabs.create({ url: optionsURL + '#bookmarks' });
      else await chrome.runtime.openOptionsPage();
      return stopped;
    }
    if (sender.documentLifecycle !== 'active') return stopped;
    if (message.type === 'bookmark') {
      const item = bookmarkFrom(message.target, message.snapshot, effective(await answerLanguage()));
      if (!item) return false;
      return addBookmark(item);
    }
    if (message.type !== 'lookup') return stopped;
    return lookup(state, tab, page, message, deadline);
  }).then(reply => typeof reply !== 'boolean' && 'network' in reply ? reply.network : reply);
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  Promise.resolve(dispatch(msg, sender)).then(reply, () => reply({ error: 'storage' }));
  return true;
});
chrome.runtime.onInstalled.addListener(() => {
  // Settings reports storage errors on the next use and still allows confirmed deletion.
  void serial(async () => { await removeUnusedGrants(); await prepareBookmarks(); }).catch(() => {});
});
chrome.action.onClicked.addListener(tab => {
  void serial(state => toggle(state, tab)).catch(() => chrome.runtime.openOptionsPage());
});
chrome.tabs.onRemoved.addListener(tab => { void serial(state => disable(state, tab, true)); });
chrome.tabs.onReplaced.addListener((_, old) => { void serial(state => disable(state, old, true)); });
chrome.tabs.onUpdated.addListener((tab, change) => {
  if (!change.status && !change.url) return;
  void serial(async state => {
    const page = state.pages[tab];
    // A fragment change can signal loading without replacing the document.
    // Address the original document only. pagehide also revokes it on reload.
    if (page && !await notify(tab, page, 'current')) {
      await disable(state, tab);
    }
  });
});
