import { availableLanguages, direction, isEnglish, languageName, languageTag, uiLocale } from '../i18n/languages.ts';
import { messages, type Messages } from '../i18n/messages.ts';
import { consentVersion, defaultModels, detectProvider, isProvider, names, origins, providers, supportsFast, validModel, validSecret, type Settings, type Provider } from '../settings/preferences.ts';
import { download, showItems } from '../settings/library.ts';
import { hardLimit, softLimit, type Bookmark } from '../core/bookmarks.ts';

const ui = chrome.i18n.getUILanguage();
const locale = uiLocale(ui);
const t = messages(locale);
document.documentElement.lang = locale;
document.documentElement.dir = direction(locale);
document.title = 'GlossTap · ' + t.settings;
document.querySelectorAll<HTMLElement>('[data-t]').forEach(element => {
  element.textContent = t[element.dataset.t as keyof Messages];
});
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const editor = el<HTMLFormElement>('editor');
const secret = el<HTMLInputElement>('secret');
const language = el<HTMLSelectElement>('language');
const fast = el<HTMLInputElement>('fast');
const service = el<HTMLSelectElement>('provider');
const model = el<HTMLInputElement>('model');
const apply = el<HTMLButtonElement>('apply');
const library = el('library');
const clear = el<HTMLButtonElement>('clear');
const age = el<HTMLInputElement>('age');
const accept = el<HTMLButtonElement>('accept');
const links: Record<Provider, string[]> = {
  openai: ['https://platform.openai.com/api-keys', 'https://openai.com/api/pricing/', 'https://platform.openai.com/usage'],
  anthropic: ['https://platform.claude.com/settings/keys', 'https://platform.claude.com/docs/en/about-claude/pricing', 'https://platform.claude.com/settings/usage'],
  gemini: ['https://aistudio.google.com/api-keys', 'https://aistudio.google.com/docs/pricing', 'https://aistudio.google.com/usage'],
};
for (const [id, doc, title] of [
  ['policy', 'privacy', locale === 'ja' ? 'プライバシーポリシー' : 'Privacy policy'],
  ['support', 'support', locale === 'ja' ? 'ヘルプ' : 'Help'],
]) {
  const link = el<HTMLAnchorElement>(id);
  link.href = doc + (locale === 'ja' ? '.ja' : '') + '.html';
  link.textContent = title;
}
const csv = el<HTMLButtonElement>('csv');
const md = el<HTMLButtonElement>('md');
for (const provider of providers) service.add(new Option(names[provider], provider));
const browser = languageTag(ui);
const usd = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumSignificantDigits: 4 });
const count = new Intl.NumberFormat(locale);
const isolate = (value: string) => '\u2068' + value + '\u2069';
secret.placeholder = t.keyHint;
language.add(new Option(t.follow + ' (' + (browser ? isolate(languageName(browser)) : t.pickLanguage) + ')', 'browser'));
for (const tag of availableLanguages(ui)) {
  language.add(new Option(languageName(tag), tag));
}

let timer: number;
let reloadRequired = false;

function feedback(text: string) {
  if (reloadRequired) return;
  el('status').textContent = text;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { el('status').textContent = ''; }, 4200);
}

function requireReload() {
  if (reloadRequired) return;
  reloadRequired = true;
  window.clearTimeout(timer);
  document.querySelector('main')!.hidden = true;
  document.querySelector('nav')!.hidden = true;
  secret.value = '';
  const status = el('status');
  status.className = 'warning';
  status.textContent = t.versionMismatch;
  status.after(el('support'));
}

class SettingsStorageError extends Error {}

function reportFailure(error: unknown) {
  feedback(error instanceof SettingsStorageError ? t.storage : t.settingsFailed);
}

async function sendSettings<T>(request: object): Promise<T> {
  if (reloadRequired) throw new Error('Reload required');
  const reply = await chrome.runtime.sendMessage({ type: 'settings', build: GLOSSTAP_BUILD, request });
  // Older workers reply false to an unknown command and treat URLs with fragments as stopped pages.
  // A current worker always wraps its result, even a false validation result.
  if (reply === false || reply?.error === 'versionMismatch' ||
      (reply?.error === 'stopped' && location.hash)) requireReload();
  if (reply?.error === 'storage') throw new SettingsStorageError();
  if (reloadRequired || !reply || typeof reply !== 'object' || !('result' in reply)) throw new Error('Invalid settings reply');
  return reply.result;
}

const entry = el<HTMLFieldSetElement>('entry');
const legacy = el<HTMLSelectElement>('legacy');
const keep = el<HTMLButtonElement>('keep');
let current: Settings | undefined;
let refreshId = 0;
let editing = false;
let saving = false;
let manual = false;

const inputKey = () => secret.value.trim().replace(/^(['"])(.*)\1$/, '$2');

function renderModel() {
  const provider = editing ? service.value : current?.connection?.provider;
  const known = isProvider(provider);
  const value = model.value.trim();
  const hint = editing ? detectProvider(inputKey()) : undefined;
  const mismatch = !!hint && provider !== hint;
  const detection = el('detection');
  detection.textContent = mismatch ? t.mismatch : hint && !manual ? t.detected :
    inputKey() && !known ? t.chooseManually : '';
  detection.classList.toggle('warning', mismatch || !known);
  entry.disabled = !editing || saving;
  model.disabled = !known || saving;
  const custom = known && value !== defaultModels[provider];
  el('modelHelp').textContent = known ? (custom && value ? t.customHelp + ' ' : '') +
    t.modelHelp + ' · ' + isolate(defaultModels[provider]) : '';
  el('resetModel').hidden = !custom || saving;
  el('cancel').hidden = !editing || !current?.connection || saving;
  const needsConsent = !editing && current?.connection && current.connection.consent !== consentVersion;
  const gemini = provider === 'gemini' && (editing || !!needsConsent);
  el('terms').hidden = !gemini;
  if (!gemini) age.checked = false;
  accept.hidden = !needsConsent;
  accept.disabled = saving || (gemini && !age.checked);
  apply.hidden = !!needsConsent;
  apply.textContent = editing ? t.save : t.apply;
  apply.disabled = saving || !known || mismatch || (gemini && !age.checked) ||
    (editing ? !inputKey() : value === current?.connection?.model);
  el('modelForm').hidden = !known || !!needsConsent;
  const group = el('providerLinks');
  if (group.dataset.provider === provider) return;
  group.dataset.provider = provider ?? '';
  group.replaceChildren();
  if (known) links[provider].forEach((href, index) => {
    const link = document.createElement('a');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noreferrer';
    link.textContent = [t.keyTitle, t.fees, locale === 'ja' ? '利用状況' : locale === 'en' ? 'Usage' : t.api][index] + ' ↗';
    group.append(link);
  });
}

function edit(open: boolean) {
  const connection = current?.connection;
  editing = open;
  age.checked = false;
  manual = false;
  secret.value = '';
  service.value = '';
  model.value = open ? '' : connection?.model ?? '';
  el('keyNote').textContent = connection ? t.replaceNote : t.keyNote;
  entry.hidden = !open;
  el('registered').hidden = open || !connection;
  renderModel();
  renderActive();
}

function renderActive() {
  if (!current) return;
  const { connection, permitted, usd: total, unknown, legacy: keys } = current;
  el('migration').hidden = !keys.length;
  editor.hidden = !!keys.length;
  if (keys.length && !legacy.options.length) {
    for (const provider of keys) legacy.add(new Option(names[provider], provider));
  }
  el('grant').hidden = !connection || permitted || editing || connection.consent !== consentVersion;
  el('connection').textContent = !connection || editing ? '' : !permitted ? t.permission :
    connection.consent !== consentVersion ? '' : current.connected ? t.connected : t.unverified;
  el('figures').hidden = !connection;
  fast.closest('label')!.hidden = editing || !connection || connection.consent !== consentVersion || !supportsFast(connection.provider, connection.model);
  if (!connection) return;
  const { provider } = connection;
  el('activeKey').textContent = isolate(names[provider]) + ' · ' + t.registered;
  fast.checked = connection.fast;
  fast.disabled = false;
  el('billingProvider').textContent = names[provider];
  const custom = connection.model !== defaultModels[provider];
  const amount = total === 0 && unknown ? '—' : usd.format(total);
  el('estimate').textContent = custom ? t.custom : t.estimate;
  el('cost').textContent = custom ? t.unpriced : amount;
  el('cost').classList.toggle('unpriced', custom);
  el('prior').hidden = !custom || !total;
  el('prior').textContent = t.prior + ' · ' + amount;
  el('unknown').textContent = count.format(unknown) + (locale === 'ja' ? '件' : '');
}

async function refresh() {
  const id = ++refreshId;
  try {
    const data = await sendSettings<Settings>({ type: 'status' });
    if (id !== refreshId) return;
    if (!Array.isArray(data?.legacy)) throw new Error();
    const old = current;
    current = data;
    if (!old || old.connection?.id !== data.connection?.id || old.legacy.length !== data.legacy.length) {
      if (old && editing && !saving && secret.value) feedback(t.changed);
      edit(!data.connection);
    } else {
      if (!editing && old.connection?.model !== data.connection?.model) model.value = data.connection?.model ?? '';
      renderModel();
      renderActive();
    }
    if (data.unreadable) feedback(t.noKey);
    if (![...language.options].some(option => option.value === data.language) && languageTag(data.language)) {
      language.add(new Option(languageName(data.language), data.language));
    }
    language.value = data.language;
    language.disabled = false;
    const tag = data.language === 'browser' ? browser : data.language;
    el('sentence').textContent = tag && isEnglish(tag) ? t.paraphrase : t.sentence;
  } catch (error) {
    if (id === refreshId) reportFailure(error);
  }
}

async function change(message: object, notice: string) {
  try {
    const result = await sendSettings<unknown>(message);
    if (result === true) feedback(notice);
    else if (result === 'staleLibrary') feedback(t.stale);
    else feedback(result === 'changed' ? t.changed : result === 'permission' ? t.permission : t.settingsFailed);
  } catch (error) { reportFailure(error); }
  if (!reloadRequired) await refresh();
}

el('replace').onclick = () => { edit(true); secret.focus(); };
el('cancel').onclick = () => edit(false);
el('delete').onclick = () => {
  const id = current?.connection?.id;
  if (id && confirm(t.deleteConfirm)) void change({ type: 'key', id, secret: null }, t.deleted);
};
keep.onclick = async () => {
  if (!confirm(t.keepConfirm)) return;
  keep.disabled = true;
  await change({ type: 'keep', provider: legacy.value }, t.saved);
  keep.disabled = false;
};
async function allow(provider: Provider) {
  try {
    if (await chrome.permissions.request(origins(provider))) return true;
  } catch { /* Permission may be blocked by browser policy. */ }
  feedback(t.permission);
  return false;
}
el('grant').onclick = async () => {
  if (current?.connection && await allow(current.connection.provider)) await refresh();
};

age.onchange = renderModel;
accept.onclick = async () => {
  const connection = current?.connection;
  if (!connection || accept.disabled || accept.hidden) return;
  accept.disabled = true;
  try {
    if (current?.permitted || await allow(connection.provider)) {
      await change({ type: 'accept', id: connection.id, consent: consentVersion }, t.saved);
    }
  } finally { renderModel(); }
};

secret.oninput = event => {
  age.checked = false;
  const value = inputKey();
  const hint = detectProvider(value);
  const pasted = (event as InputEvent).inputType === 'insertFromPaste';
  if (!value || (pasted && hint)) manual = false;
  if (!manual && (pasted || service.value !== (hint ?? ''))) {
    service.value = hint ?? '';
    model.value = hint ? defaultModels[hint] : '';
  }
  renderModel();
};
service.onchange = () => {
  manual = true;
  model.value = isProvider(service.value) ? defaultModels[service.value] : '';
  renderModel();
};
model.oninput = renderModel;
el('resetModel').onclick = () => {
  const provider = editing ? service.value : current?.connection?.provider;
  if (!isProvider(provider)) return;
  model.value = defaultModels[provider];
  renderModel();
  if (!editing) editor.requestSubmit();
};
editor.onsubmit = async event => {
  event.preventDefault();
  if (!current || saving || apply.disabled || apply.hidden) return;
  const id = current.connection?.id ?? null;
  const value = model.value.trim();
  if (!validModel(value)) return feedback(t.invalidModel);
  if (!editing) return change({ type: 'model', id, model: value }, t.saved);
  const provider = service.value;
  const key = inputKey();
  if (!isProvider(provider) || !validSecret(provider, key)) return feedback(t.invalidKey);
  saving = true;
  renderModel();
  try {
    // Request access directly in the submit gesture, before any asynchronous storage work.
    if (!(current.connection?.provider === provider && current.permitted) && !await allow(provider)) return;
    await change({ type: 'key', id, provider, model: value, secret: key, consent: consentVersion }, t.saved);
  } finally {
    saving = false;
    renderModel();
  }
};
language.onchange = () => {
  language.disabled = true;
  void change({ type: 'language', language: language.value }, t.saved);
};
fast.onchange = () => {
  fast.disabled = true;
  void change({ type: 'fast', id: current?.connection?.id, fast: fast.checked }, t.saved);
};
let items: Bookmark[] = [];
let unreadableIds: string[] = [];
let libraryId = 0;
async function refreshLibrary() {
  try {
    const id = ++libraryId;
    const list = await sendSettings<Bookmark[] | { unreadableIds: string[] }>({ type: 'bookmarks' });
    if (library.hidden || id !== libraryId) return;
    if (list && !Array.isArray(list) && Array.isArray(list.unreadableIds)) {
      unreadableIds = list.unreadableIds;
      items = [];
      el('items').textContent = t.storage;
      el('total').textContent = t.bookmarks + ' (' + count.format(unreadableIds.length) + ')';
      csv.disabled = md.disabled = true;
      clear.disabled = !unreadableIds.length;
      el('limit').hidden = true;
      return;
    }
    if (!Array.isArray(list)) throw new Error();
    unreadableIds = [];
    if (items.length && items.length === list.length && items.every((item, i) => item.id === list[i].id)) return items;
    items = list;
    el('total').textContent = t.exportAll + ' (' + count.format(items.length) + ')';
    csv.disabled = md.disabled = clear.disabled = !items.length;
    el('limit').hidden = items.length <= softLimit;
    el('limit').textContent = items.length >= hardLimit ? t.full : t.nearLimit;
    showItems(el('items'), items, t, async id => {
      await change({ type: 'deleteBookmark', id }, t.removed);
      await refreshLibrary();
    });
    return items;
  } catch (error) { reportFailure(error); }
}
function openLibrary(open: boolean) {
  if (reloadRequired) return;
  el('status').textContent = '';
  library.hidden = !open;
  el('settings').hidden = open;
  el('showBookmarks').setAttribute('aria-pressed', String(open));
  el('showSettings').setAttribute('aria-pressed', String(!open));
  document.title = 'GlossTap · ' + (open ? t.bookmarks : t.settings);
  window.scrollTo(0, 0);
  if (open) void refreshLibrary();
  else {
    items = [];
    unreadableIds = [];
    el('items').replaceChildren();
    csv.disabled = md.disabled = clear.disabled = true;
    void refresh();
  }
}
async function exportAll(format: 'csv' | 'md') {
  // Another tab can save a bookmark while this page stays open.
  const latest = await refreshLibrary();
  if (latest?.length) download(latest, format);
}
clear.onclick = async () => {
  const ids = unreadableIds.length ? unreadableIds : items.map(item => item.id);
  const warning = unreadableIds.length ? t.storage + '\n\n' : '';
  if (!ids.length || !confirm(warning + t.clear + ' (' + count.format(ids.length) + ')\n\n' + t.confirmClear)) return;
  clear.disabled = true;
  await change({ type: 'clearBookmarks', ids }, t.removed);
  await refreshLibrary();
  clear.disabled = !items.length && !unreadableIds.length;
};
csv.onclick = () => exportAll('csv');
md.onclick = () => exportAll('md');
el('openBookmarks').onclick = el('showBookmarks').onclick = () => openLibrary(true);
el('showSettings').onclick = () => openLibrary(false);
window.addEventListener('focus', () => library.hidden ? refresh() : refreshLibrary());
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' || (area === 'session' && changes.session)) void refresh();
});
void refresh();
if (location.hash === '#bookmarks') openLibrary(true);
