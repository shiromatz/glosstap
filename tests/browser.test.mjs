import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdtemp, cp, readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { unzipSync } from 'fflate';
import metadata from '../package.json' with { type: 'json' };
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { consentVersion, origins } from '../src/settings/preferences.ts';
import ja from '../src/i18n/locales/ja.json' with { type: 'json' };

const browserPath = process.env.CHROME_PATH;
let source = resolve('dist/chrome');
const scratch = process.env.GLOSSTAP_TEST_DIR || tmpdir();
const screenshots = process.env.GLOSSTAP_SCREENSHOTS === '1';
if (process.env.GLOSSTAP_TEST_PACKAGE === '1') {
  source = await mkdtemp(join(scratch, 'glosstap-package-'));
  const files = unzipSync(await readFile('dist/glosstap-' + metadata.version + '.zip'));
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']));
  assert.equal(manifest.version, metadata.version);
  assert.equal(manifest.minimum_chrome_version, '128');
  for (const [name, data] of Object.entries(files)) {
    assert(/^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(name) && !name.includes('..'));
    const path = join(source, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  }
}
const article = `<!doctype html><html lang="ja"><meta charset="utf-8">
<title>A walk by the river</title>
<style>
body {margin:0;background:#faf9f4;color:#213b35;font:22px/1.75 Georgia,serif}
article {width:790px;margin:65px auto}
header {padding-bottom:18px;border-bottom:1px solid #abbfb4;font:600 13px system-ui;letter-spacing:2px;color:#327569}
h1 {font-size:46px;line-height:1.1;margin:35px 0 25px}
</style>
<article><header>FIELD NOTES &nbsp; / &nbsp; SHORT READS</header>
<h1>A walk by the river</h1>
<p>It was a bright morning in May. The city was just beginning to stir.</p>
<p>After visiting the <span id="first">bank</span>, Maya took a shortcut to the river and sat on its <span id="second">bank</span>.</p>
<p>She had been looking forward to this walk all week. Even the noise of the morning traffic seemed far away.</p>
<p>A small boat appeared around the bend. She <span id="phrase">looked</span> up at the bridge and waved to the captain.</p>
<p lang="ja">明示的な言語指定 <span id="skip">hidden</span></p>
<p style="height:0;overflow:hidden">An invisible sentence.</p>
<p>She admired the <span id="end">sunset</span>.</p>
</article></html>`;

// This script runs only in a disposable copy. Use real MV3 messaging, isolated
// content scripts and IndexedDB. No external requests or paid credentials.
function harness() {
  self.calls = [];
  self.aborts = 0;
  self.delay = 1;
  self.allowed = new Set();
  const original = chrome.action.onClicked.addListener.bind(chrome.action.onClicked);
  chrome.action.onClicked.addListener = callback => {
    self.activate = async () => {
      const [tab] = await chrome.tabs.query({ url: 'http://127.0.0.1/*' });
      callback(tab);
    };
    original(callback);
  };
  const listen = chrome.permissions.onRemoved.addListener.bind(chrome.permissions.onRemoved);
  chrome.permissions.onRemoved.addListener = handler => {
    self.revoke = () => { self.allowed.clear(); handler({ origins: ['https://api.openai.com/*'] }); };
    listen(handler);
  };
  chrome.permissions.contains = async ({ origins }) => self.allowed.has(origins[0]);
  chrome.permissions.remove = async ({ origins }) => self.allowed.delete(origins[0]);
  self.fetch = async (url, init) => {
    const request = JSON.parse(init.body);
    const input = JSON.parse(request.input);
    self.calls.push(input);
    self.sentAt = Date.now();
    await new Promise((resolve, reject) => {
      const timer = self.delay === null ? undefined : setTimeout(resolve, self.delay);
      self.respond = resolve;
      init.signal.addEventListener('abort', () => { self.aborts++; clearTimeout(timer); reject(init.signal.reason); });
    });
    if (self.fail) return Response.json({}, { status: 401 });
    const word = 'before' in input;
    const grammar = request.instructions.includes('Explain the grammar');
    const ja = request.instructions.includes('tag ja');
    const phrase = word && input.target === 'looked';
    const meaning = ja ? '見上げる' : 'raise your eyes';
    const gloss = input.target === 'bank'
      ? input.before.endsWith('its ') ? ja ? '川岸' : 'land beside a river' : ja ? '銀行' : 'financial institution'
      : ja ? '夕日' : 'evening sun';
    const text = word ? phrase ? meaning : gloss : grammar
      ? ja ? '主語は Maya です。took と sat が and で結ばれ、二つの動作を表します。its は the river を指します。'
        : 'Maya is the subject. The verbs took and sat share that subject. The word its refers to the river.'
      : ja ? '銀行に寄ったあと、マヤは近道で川まで行き、川岸に腰を下ろした。'
        : 'Maya went to the bank. Then she took a shorter path to the river and sat by the water.';
    const value = { text, uncertain: false };
    if (word) Object.assign(value, { phrase: phrase ? 'looked up' : null, meaning: phrase ? meaning : null });
    return Response.json({
      status: 'completed', service_tier: 'default', model: request.model,
      usage: { input_tokens: 450, output_tokens: 50, input_tokens_details: { cached_tokens: 0 } },
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }],
    });
  };
}

async function launch(t, dir, locale, capture = false) {
  const profile = await mkdtemp(join(scratch, 'glosstap-profile-'));
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: browserPath, headless: true, viewport: { width: 1280, height: 800 }, locale,
    args: ['--no-first-run', '--disable-background-networking', '--lang=' + locale,
      '--disable-extensions-except=' + dir, '--load-extension=' + dir],
  });
  t.after(() => context.close());
  context.setDefaultTimeout(7000);
  const example = capture ? article.slice(0, article.indexOf('<p lang=')) + '</article></html>' : article;
  await context.route(/^https?:/, route => route.request().url().startsWith('http://127.0.0.1/')
    ? route.fulfill({ contentType: 'text/html', body: example }) : route.abort());
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const url = new URL('options.html', worker.url()).href;
  // Exercise the actual install flow. Opening a second options tab can race Chrome.
  await waitFor(() => context.pages().some(page => page.url() === url));
  const settings = context.pages().find(page => page.url() === url);
  await settings.waitForLoadState();
  if (capture) {
    await settings.addInitScript(lang => { chrome.i18n.getUILanguage = () => lang; }, locale);
    await settings.reload();
  }
  await settings.locator('#secret').waitFor();
  return { context, worker, settings };
}

test('production extension opens in a fresh profile with no provider grant', async t => {
  const { settings, worker } = await launch(t, source, 'en-US');
  assert.deepEqual((await worker.evaluate(() => chrome.permissions.getAll())).origins, []);
  assert(await settings.locator('#policy').isVisible());
  assert.equal(await settings.locator('#provider option').count(), 3);
  assert(await settings.locator('#notices #apply').isVisible());
  assert(!await settings.locator('#figures').isVisible());
  for (const value of ['foreign-EXAMPLE', 'sk-ant-admin01-EXAMPLE']) {
    await settings.locator('#secret').fill(value);
    assert(await settings.locator('#apply').isDisabled());
    assert(await settings.locator('#detection').textContent());
    assert.equal(await settings.locator('#secret').getAttribute('aria-invalid'), 'true');
  }
  await settings.locator('#secret').fill('sk-ant-api03-EXAMPLE');
  assert.equal(await settings.locator('#provider').inputValue(), 'anthropic');
  assert(await settings.locator('#apply').isEnabled());
  assert.equal(await settings.locator('#secret').getAttribute('aria-invalid'), 'false');
  await settings.locator('#provider').selectOption('openai');
  assert.equal(await settings.locator('#provider').getAttribute('aria-invalid'), 'true');
  assert(await settings.locator('#apply').isDisabled());
  assert.equal((await worker.evaluate(() => chrome.permissions.getAll())).origins.length, 0);
});

// The credentials are synthetic and live only in the disposable Chrome profile.
async function credential(settings, reset = false) {
  return settings.evaluate(reset => new Promise((resolve, reject) => {
    const open = indexedDB.open('glosstap');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('credentials', reset ? 'readwrite' : 'readonly');
      const store = tx.objectStore('credentials');
      const read = store.get('active');
      read.onsuccess = () => {
        if (reset) {
          const { consent, ...entry } = read.result;
          if (reset === 'previous') entry.consent = 1;
          store.put(entry, 'active');
        }
      };
      tx.onabort = () => { db.close(); reject(tx.error); };
      tx.oncomplete = () => {
        db.close();
        const { id, provider, model, fast, encrypted, consent } = read.result;
        resolve({ id, provider, model, fast, encrypted: [...new Uint8Array(encrypted)], consent: consent ?? null });
      };
    };
  }), reset);
}

async function reconsent(t, provider = 'openai', reset = true) {
  const dir = await mkdtemp(join(scratch, 'glosstap-consent-'));
  await cp(source, dir, { recursive: true });
  // Pre-grant only this origin as it would be for an existing user. Chrome's
  // real permission API and the shipped options and worker bundles are used.
  const file = join(dir, 'manifest.json');
  const manifest = JSON.parse(await readFile(file, 'utf8'));
  const origin = origins(provider).origins[0];
  manifest.host_permissions = [origin];
  manifest.optional_host_permissions = manifest.optional_host_permissions.filter(value => value !== origin);
  await writeFile(file, JSON.stringify(manifest));
  const { settings, worker } = await launch(t, dir, 'en-US');
  await worker.evaluate(() => {
    self.requests = 0;
    self.fetch = async () => { self.requests++; throw new Error('Unexpected API request'); };
  });
  await settings.locator('#secret').fill(provider === 'anthropic' ? 'sk-ant-api03-EXAMPLE' : 'sk-proj-EXAMPLE');
  await settings.locator('#apply').click();
  await settings.locator('#registered').waitFor();
  const original = await credential(settings, reset);
  assert.equal(original.consent, consentVersion);
  await settings.addInitScript(() => { chrome.i18n.getUILanguage = () => 'ja'; });
  await settings.reload();
  const accept = settings.locator('#accept');
  await accept.waitFor();
  assert.equal(await accept.textContent(), ja.agree);
  return { settings, worker, original, accept };
}

async function notice(page, expected) {
  await page.waitForFunction(text => document.getElementById('status').textContent === text, expected);
}

test('re-consent survives reopening and preserves the existing OpenAI key', async t => {
  const { settings, worker, original, accept } = await reconsent(t, 'openai', 'previous');
  assert.equal(await settings.locator('[data-t="holdCost"]').innerText(), ja.holdCost);
  await accept.click();
  await notice(settings, ja.saved);
  await accept.waitFor({ state: 'hidden' });
  await settings.reload();
  await settings.locator('#registered').waitFor();
  assert(await accept.isHidden());
  assert.deepEqual(await credential(settings), original);
  assert.equal(await worker.evaluate(() => self.requests), 0);
});

test('Anthropic re-consent displays the same disclosures and keeps the key', async t => {
  const { settings, worker, original, accept } = await reconsent(t, 'anthropic');
  assert(await settings.locator('#notices #accept').isVisible());
  assert(await accept.isEnabled());
  await accept.click();
  await notice(settings, ja.saved);
  assert.deepEqual(await credential(settings), original);
  assert.equal(await worker.evaluate(() => self.requests), 0);
});

test('re-consent respects optional permission denial, revocation and a later grant', async t => {
  const { settings, worker } = await fixture(t, 'en-US');
  const original = await credential(settings, true);
  const origin = origins('openai').origins[0];
  await worker.evaluate(() => self.allowed.clear());
  await settings.addInitScript(() => {
    chrome.i18n.getUILanguage = () => 'ja';
    chrome.permissions.request = async () => false;
  });
  await settings.bringToFront();
  await settings.reload();
  const accept = settings.locator('#accept');
  await accept.click();
  await notice(settings, ja.permission);
  assert.equal((await credential(settings)).consent, null);

  // The worker must check again if Chrome loses the grant after the prompt.
  await settings.evaluate(() => {
    document.getElementById('status').textContent = '';
    chrome.permissions.request = async () => true;
  });
  await accept.click();
  await notice(settings, ja.permission);
  assert.equal((await credential(settings)).consent, null);
  await worker.evaluate(origin => { self.allowed.add(origin); }, origin);
  await accept.click();
  await notice(settings, ja.saved);
  assert.deepEqual(await credential(settings), original);
  assert.deepEqual(await worker.evaluate(() => [...self.allowed]), [origin]);
  assert.equal(await worker.evaluate(() => self.calls.length), 0);
});

test('re-consent reports a failed database write as storage and allows a retry', async t => {
  const { settings, worker, original, accept } = await reconsent(t);
  await worker.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const result = put.apply(this, args);
      if (this.name === 'credentials') {
        IDBObjectStore.prototype.put = put;
        this.transaction.abort();
      }
      return result;
    };
  });
  await accept.click();
  await notice(settings, ja.storage);
  assert.deepEqual(await credential(settings), { ...original, consent: null });
  await accept.click();
  await notice(settings, ja.saved);
  assert.deepEqual(await credential(settings), original);
});

test('re-consent refuses a mismatched build and legacy commands before touching storage', async t => {
  const { settings, worker, original, accept } = await reconsent(t);
  await worker.evaluate(() => {
    const open = indexedDB.open.bind(indexedDB);
    self.reads = 0;
    indexedDB.open = (...args) => { self.reads++; return open(...args); };
  });
  const legacy = await settings.evaluate(({ id, consent }) =>
    chrome.runtime.sendMessage({ type: 'accept', id, consent }), original);
  assert.deepEqual(legacy, { error: 'versionMismatch' });
  await settings.evaluate(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = msg => send({ ...msg, build: 'different-build' });
  });
  await accept.click();
  await notice(settings, ja.versionMismatch);
  assert(await accept.isHidden());
  assert(await settings.locator('#support').isVisible());
  assert.equal(await worker.evaluate(() => self.reads), 0);
  assert.deepEqual(await credential(settings), { ...original, consent: null });
});

test('a legacy worker rejecting the new command is distinct from a broken message channel', async t => {
  const { settings } = await launch(t, source, 'en-US');
  await settings.addInitScript(() => {
    chrome.i18n.getUILanguage = () => 'ja';
    chrome.runtime.sendMessage = async () => {
      if (location.hash === '#lost') throw new Error('Channel closed');
      if (location.hash) return { error: 'stopped' };
      // The previous worker returns false for unknown commands.
      return false;
    };
  });
  await settings.reload();
  await notice(settings, ja.versionMismatch);
  assert(await settings.locator('#secret').isHidden());
  await settings.evaluate(() => { location.hash = 'bookmarks'; });
  await settings.reload();
  await notice(settings, ja.versionMismatch);
  assert(await settings.locator('#support').isVisible());
  await settings.evaluate(() => { location.hash = 'lost'; });
  await settings.reload();
  await notice(settings, ja.settingsFailed);
});

async function fixture(t, locale, capture = false) {
  const dir = await mkdtemp(join(scratch, 'glosstap-fixture-'));
  await cp(source, dir, { recursive: true });
  const file = join(dir, 'manifest.json');
  const manifest = JSON.parse(await readFile(file, 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*'];
  manifest.background.service_worker = 'fixture.js';
  await writeFile(file, JSON.stringify(manifest));
  const imports = await build({ stdin: { contents: `
    import {addBookmark, clearBookmarks, bookmarkIds} from './src/browser/bookmarks.ts';
    self.library = {addBookmark, clearBookmarks, bookmarkIds};
  `, resolveDir: process.cwd() }, bundle: true, write: false });
  const language = capture ? 'chrome.i18n.getUILanguage = () => ' + JSON.stringify(locale) + ';\n' : '';
  await writeFile(join(dir, 'fixture.js'), language + '(' + harness.toString() + ')();\n' +
    'importScripts("worker.js");\n' + imports.outputFiles[0].text);
  const { context, settings, worker } = await launch(t, dir, locale, capture);
  await settings.evaluate(() => { chrome.permissions.request = async () => true; });
  await worker.evaluate(() => { self.allowed.add('https://api.openai.com/*'); });
  await settings.locator('#secret').fill('sk-proj-EXAMPLE');
  await settings.locator('#apply').click();
  await settings.locator('#registered').waitFor();
  const page = await context.newPage();
  await page.goto('http://127.0.0.1/river');
  await worker.evaluate(() => self.activate());
  await page.waitForFunction(() => globalThis.document.readyState === 'complete');
  await waitFor(async () => worker.evaluate(async () => Object.keys((await chrome.storage.session.get('session')).session.pages).length > 0));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Accessibility.enable');
  const tree = async () => (await cdp.send('Accessibility.getFullAXTree')).nodes;
  const visible = async name => (await tree()).some(n => n.name?.value === name);
  // A grammar note can contain separate English spans inside one paragraph.
  const reading = async () => (await tree()).filter(n => n.role.value === 'StaticText')
    .map(n => n.name.value).join('').replace(/\s+/g, ' ');
  const button = async name => {
    const node = (await tree()).find(n => n.role.value === 'button' && n.name.value === name);
    assert(node, 'Missing button ' + name);
    const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: node.backendDOMNodeId });
    const [x, y, , , x2, y2] = model.border;
    await page.mouse.click((x + x2) / 2, (y + y2) / 2);
  };
  return { context, worker, page, settings, visible, button, reading };
}

async function waitFor(check, timeout = 6000) {
  const deadline = Date.now() + timeout;
  while (!await check()) {
    if (Date.now() > deadline) throw new Error('Condition not met: ' + check);
    await new Promise(resolve => setTimeout(resolve, 35));
  }
}

test('hold sends one sentence at 600 ms, shows two states and waits for release to reveal the answer', async t => {
  const { page, worker, visible, button, reading } = await fixture(t, 'ja', true);
  await worker.evaluate(() => { self.delay = null; });
  await page.evaluate(() => {
    const field = document.createElement('input');
    const ticker = document.createElement('div');
    ticker.style.cssText = 'position:fixed;top:0;height:20px;width:100px;overflow:auto';
    ticker.innerHTML = '<div style="height:200px">News</div>';
    document.body.append(field, ticker);
    field.focus({ preventScroll: true });
    document.addEventListener('mousedown', () => { ticker.scrollTop = 50; });
    document.addEventListener('pointerdown', e => { window.pressedAt = performance.timeOrigin + e.timeStamp; });
    window.siteClicks = 0;
    document.addEventListener('click', () => window.siteClicks++);
  });
  await page.locator('#second').hover();
  await page.mouse.down();
  await page.waitForTimeout(400);
  assert.equal(await worker.evaluate(() => self.calls.length), 0);
  assert(!await visible('一文翻訳中…'));
  await waitFor(() => visible('一文翻訳中…'));
  await waitFor(() => worker.evaluate(() => self.calls.length === 1));
  const elapsed = await worker.evaluate(() => self.sentAt) - await page.evaluate(() => window.pressedAt);
  assert(elapsed >= 595 && elapsed < 1600, 'Request started after ' + elapsed + ' ms');
  assert.deepEqual(await worker.evaluate(() => self.calls[0]), {
    previous: ['It was a bright morning in May.', 'The city was just beginning to stir.'],
    target: 'After visiting the bank, Maya took a shortcut to the river and sat on its bank.',
  });
  assert(!await visible('GlossTap'));
  await worker.evaluate(() => self.respond());
  await waitFor(() => visible('✓ 離すと訳を表示'));
  assert(!await visible('一文翻訳中…'));
  assert(!await visible('GlossTap'));
  await page.mouse.up();
  await waitFor(() => visible('銀行に寄ったあと、マヤは近道で川まで行き、川岸に腰を下ろした。'));
  assert(!await visible('✓ 離すと訳を表示'));
  assert(!await visible(ja.loading));
  assert.equal(await page.evaluate(() => window.siteClicks), 1);
  assert.equal(await worker.evaluate(() => self.calls.length), 1);
  await worker.evaluate(() => { self.delay = 1; });
  await button(ja.explain);
  await waitFor(async () => (await reading()).includes('主語は Maya です。took と sat が and で結ばれ、二つの動作を表します。its は the river を指します。'));
  assert.equal(await worker.evaluate(() => self.calls.length), 2);
});

test('hold on a common word shows the pending panel on release, then honors a language change', async t => {
  const { page, worker, visible, settings } = await fixture(t, 'en-US', true);
  await page.locator('#first').evaluate(el => {
    el.previousSibling.data = 'After visiting ';
    el.insertAdjacentHTML('beforebegin', '<span id="common">the</span> ');
  });
  await page.locator('#common').click();
  await page.waitForTimeout(100);
  assert.equal(await worker.evaluate(() => self.calls.length), 0);
  await worker.evaluate(() => { self.delay = null; });
  await page.locator('#common').hover();
  await page.mouse.down();
  await waitFor(() => visible('Rephrasing…'));
  await waitFor(() => worker.evaluate(() => self.calls.length === 1));
  await page.mouse.up();
  await waitFor(() => visible('Reading in context…'));
  assert(!await visible('Rephrasing…'));
  await worker.evaluate(() => self.respond());
  await waitFor(() => visible('Explain grammar'));
  assert.equal(await worker.evaluate(() => self.calls.length), 1);
  await settings.bringToFront();
  await settings.selectOption('#language', 'ja');
  await settings.waitForFunction(() => !document.querySelector('#language').disabled);
  await page.bringToFront();
  await page.locator('#first').hover();
  await page.mouse.down();
  await waitFor(() => visible('Translating sentence…'));
  await waitFor(() => worker.evaluate(() => self.calls.length === 2));
  await worker.evaluate(() => self.respond());
  await waitFor(() => visible('✓ Release to see translation'));
  await page.mouse.up();
  await waitFor(() => visible('銀行に寄ったあと、マヤは近道で川まで行き、川岸に腰を下ろした。'));
  assert.equal(await worker.evaluate(() => self.calls.length), 2);
});

test('hold is disarmed by movement, modifiers, a changed sentence or a site-cancelled press', async t => {
  const { page, worker, visible } = await fixture(t, 'en-US', true);
  const word = page.locator('#second');
  for (const action of ['move', 'modifier', 'change', 'prevent', 'escape']) {
    if (action === 'prevent') await word.evaluate(el =>
      el.addEventListener('mousedown', e => e.preventDefault(), { once: true }));
    await word.hover();
    await page.mouse.down();
    if (action === 'move') {
      const box = await word.boundingBox();
      await page.mouse.move(box.x + box.width / 2 + 6, box.y + box.height / 2);
    }
    if (action === 'modifier') await page.keyboard.press('Shift');
    if (action === 'change') await page.locator('#first').evaluate(el => { el.textContent = 'park'; });
    if (action === 'escape') await page.keyboard.press('Escape');
    await page.waitForTimeout(680);
    assert(!await visible('Rephrasing…') && !await visible('✓ Release to see result'), action);
    await page.mouse.up();
    await page.waitForTimeout(50);
    assert.equal(await worker.evaluate(() => self.calls.length), 0, action);
    assert(!await visible('GlossTap'), action);
    await page.evaluate(() => getSelection().removeAllRanges());
  }
});

test('cancelling a started hold aborts it, suppresses the click and frees the next lookup', async t => {
  const { page, worker, visible } = await fixture(t, 'en-US', true);
  await worker.evaluate(() => { self.delay = null; });
  const word = page.locator('#first');
  for (const action of ['escape', 'drag']) {
    await word.hover();
    await page.mouse.down();
    await waitFor(() => visible('Rephrasing…'));
    const count = action === 'escape' ? 1 : 2;
    await waitFor(() => worker.evaluate(n => self.calls.length === n, count));
    if (action === 'escape') await page.keyboard.press('Escape');
    else await page.locator('#second').hover();
    await page.mouse.up();
    await waitFor(() => worker.evaluate(n => self.aborts === n, count));
    assert(!await visible('Rephrasing…'));
    assert(!await visible('GlossTap'));
    if (action === 'drag') assert(await page.evaluate(() => !!getSelection().toString()));
    await page.evaluate(() => getSelection().removeAllRanges());
  }
  await word.hover();
  await page.mouse.down();
  await waitFor(() => worker.evaluate(() => self.calls.length === 3));
  await page.mouse.up();
  await waitFor(() => visible('Reading in context…'));
  await page.keyboard.press('Escape');
  await waitFor(() => worker.evaluate(() => self.aborts === 3));
  assert(!await visible('GlossTap'));
  await worker.evaluate(() => { self.delay = 1; });
  await page.evaluate(() => {
    const input = document.createElement('input');
    document.body.append(input);
    input.focus({ preventScroll: true });
  });
  await page.locator('#second').click();
  await waitFor(() => visible('land beside a river'));
  assert.equal(await worker.evaluate(() => self.calls.length), 4);
});

test('hold keeps errors out of the success hint and dismisses a completed hint on Escape', async t => {
  const { page, worker, visible } = await fixture(t, 'en-US', true);
  await page.locator('#first').hover();
  await page.mouse.down();
  await waitFor(() => visible('✓ Release to see result'));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert(!await visible('✓ Release to see result'));
  assert(!await visible('GlossTap'));
  await worker.evaluate(() => { self.delay = null; self.fail = true; });
  await page.locator('#second').hover();
  await page.mouse.down();
  await waitFor(() => visible('Rephrasing…'));
  await waitFor(() => worker.evaluate(() => self.calls.length === 2));
  await worker.evaluate(() => self.respond());
  await waitFor(() => visible('⚠ Release to see result'));
  assert(!await visible('✓ Release to see result'));
  assert(!await visible('GlossTap'));
  await page.mouse.up();
  await waitFor(() => visible('The provider rejected the key. Check it in Settings.'));
  assert.equal(await worker.evaluate(() => self.calls.length), 2);
  await page.keyboard.press('Escape');
  await page.locator('#first').hover();
  await page.mouse.down();
  await waitFor(() => worker.evaluate(() => self.calls.length === 3));
  await page.mouse.up();
  await waitFor(() => visible('Reading in context…'));
  await worker.evaluate(() => self.respond());
  await waitFor(() => visible('The provider rejected the key. Check it in Settings.'));
  assert(!await visible('Reading in context…'));
  assert.equal(await worker.evaluate(() => self.calls.length), 3);
});

test('hold uses the release timestamp when pointerup beats the timer', async t => {
  const { context, page, worker, visible } = await fixture(t, 'en-US', true);
  const cdp = await context.newCDPSession(page);
  const box = await page.locator('#second').boundingBox();
  const position = { x: box.x + box.width / 2, y: box.y + box.height / 2, button: 'left', clickCount: 1 };
  // Deliver trusted events back-to-back, but timestamp them 600 ms apart.
  const timestamp = Date.now() / 1000;
  await cdp.send('Input.dispatchMouseEvent', { ...position, type: 'mousePressed', buttons: 1, timestamp });
  await cdp.send('Input.dispatchMouseEvent', { ...position, type: 'mouseReleased', buttons: 0, timestamp: timestamp + 0.601 });
  await waitFor(() => visible('Explain grammar'));
  const calls = await worker.evaluate(() => self.calls);
  assert.equal(calls.length, 1);
  assert.match(calls[0].target, /^After visiting the bank/);
  assert(!await visible('Rephrasing…'));
});

test('page consent, double-click reuse, quick switching and article guard', async t => {
  const { page, settings, worker, visible } = await fixture(t, 'en-US');
  const calls = () => worker.evaluate(() => self.calls);
  await page.locator('#skip').click();
  await page.locator('#second').dblclick({ delay: 40 });
  await waitFor(async () => (await calls()).length === 1);
  await page.waitForTimeout(520);
  assert(!await visible('GlossTap'));
  await page.locator('#second').click();
  await waitFor(() => visible('land beside a river'));
  assert.equal((await calls()).length, 1);
  await page.keyboard.press('Escape');
  await worker.evaluate(() => { self.delay = 850; });
  await page.locator('#first').click();
  await waitFor(async () => (await calls()).length === 2);
  await page.locator('#end').click();
  await waitFor(() => visible('Reading in context…'));
  await waitFor(() => visible('evening sun'));
  assert.equal((await calls()).length, 3);
  assert.deepEqual((await calls()).at(-1).previous, []);
  await page.evaluate(() => { location.hash = 'another-article'; });
  await waitFor(async () => !await visible('GlossTap'));
  await page.locator('#first').click();
  await page.waitForTimeout(350);
  assert.equal((await calls()).length, 3);
  await settings.bringToFront();
  await settings.locator('#fast').check();
  await settings.locator('#model').fill('other-model');
  await settings.locator('#apply').click();
  await settings.locator('#fast').waitFor({ state: 'hidden' });
  await settings.locator('#resetModel').click();
  await settings.locator('#fast').waitFor();
  assert(!await settings.locator('#fast').isChecked());
});

test('encrypted library, concurrent hard limit, stale confirmation and bulk delete', async t => {
  const { settings, worker, page, button, visible } = await fixture(t, 'en-US');
  await worker.evaluate(async () => {
    const sample = () => ({ id: crypto.randomUUID(), savedAt: new Date().toISOString(), kind: 'word', word: 'bank',
      language: 'en', sentence: 'A private test sentence.', answer: 'shore', phrase: '', meaning: '', grammar: '', uncertain: false });
    self.addSample = () => self.library.addBookmark(sample());
    self.fill = async n => {
      while (n > 0) {
        await Promise.all(Array.from({ length: Math.min(n, 100) }, self.addSample));
        n -= 100;
      }
    };
    await self.fill(999);
  });
  for (const [word, count] of [['#second', 1000], ['#first', 1001]]) {
    await page.locator(word).click();
    await waitFor(() => visible('Bookmark'));
    await button('Bookmark');
    await waitFor(() => visible('✓ Saved'));
    assert.equal(await visible('View and export'), count > 1000);
    assert.equal(await worker.evaluate(async () => (await self.library.bookmarkIds()).length), count);
    await page.keyboard.press('Escape');
  }
  const result = await worker.evaluate(async () => {
    await self.fill(998);
    const ids = await self.library.bookmarkIds();
    const pair = await Promise.all([self.addSample(), self.addSample()]);
    const stale = await self.library.clearBookmarks(ids);
    const raw = await new Promise(resolve => {
      const r = indexedDB.open('glosstap-bookmarks');
      r.onsuccess = () => {
        const tx = r.result.transaction('bookmarks');
        const read = tx.objectStore('bookmarks').get(ids[0]);
        read.onsuccess = () => resolve(!read.result.sentence && read.result.encrypted instanceof ArrayBuffer);
        tx.oncomplete = () => r.result.close();
      };
    });
    return { pair, stale, raw };
  });
  assert.deepEqual(result.pair.map(r => r.saved).sort(), [false, true]);
  assert(result.pair.every(r => r.count === 2000));
  assert.equal(result.stale, false);
  assert(result.raw);
  await page.locator('#second').click();
  await waitFor(() => visible('Bookmark'));
  await button('Bookmark');
  await waitFor(() => visible('View and export'));
  const tab = settings.context().waitForEvent('page');
  await button('View and export');
  const opened = await tab;
  await opened.locator('#limit').waitFor();
  assert.match(await opened.locator('#limit').textContent(), /2,000/);
  await opened.close();
  await settings.bringToFront();
  await settings.locator('#showBookmarks').click();
  await settings.locator('#limit').waitFor();
  assert.equal(await settings.locator('#items details').count(), 2000);
  const pendingDownload = settings.waitForEvent('download');
  await settings.locator('#csv').click();
  const csv = await readFile(await (await pendingDownload).path(), 'utf8');
  assert.equal(csv.trimEnd().split('\n').length, 2001);
  settings.once('dialog', d => d.dismiss());
  await settings.locator('#clear').click();
  assert.equal(await settings.locator('#items details').count(), 2000);
  settings.once('dialog', d => d.accept());
  await settings.locator('#clear').click();
  await settings.locator('#limit').waitFor({ state: 'hidden' });
  assert.equal(await settings.locator('#items details').count(), 0);
  assert(await settings.locator('#clear').isDisabled());
  assert(await settings.locator('#csv').isDisabled());
});

test('legacy plaintext is sealed without losing the original entry', async t => {
  const { context } = await launch(t, source, 'en-US');
  const page = await context.newPage();
  await page.goto('http://127.0.0.1/migration');
  const { outputFiles } = await build({ stdin: { contents: `
    import {bookmarkIds, readLibrary, clearBookmarks, addBookmark} from './src/browser/bookmarks.ts';
    globalThis.storageTest = {bookmarkIds, readLibrary, clearBookmarks, addBookmark};
  `, resolveDir: process.cwd() }, bundle: true, write: false });
  await page.addScriptTag({ content: outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const old = { id: crypto.randomUUID(), savedAt: new Date().toISOString(), sentence: 'Archived sentence.' };
    await new Promise((resolve, reject) => {
      const open = indexedDB.open('glosstap-bookmarks', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('bookmarks').add(old, old.id);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => { open.result.close(); resolve(); };
    });
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args);
      if (this.name === 'bookmarks') {
        IDBObjectStore.prototype.put = put;
        this.transaction.abort();
      }
      return request;
    };
    const interrupted = await self.storageTest.readLibrary([old.id]).then(() => false, () => true);
    const plain = (await self.storageTest.readLibrary(await self.storageTest.bookmarkIds())).items;
    const sealed = await new Promise(resolve => {
      const open = indexedDB.open('glosstap-bookmarks');
      open.onsuccess = () => {
        const req = open.result.transaction('bookmarks').objectStore('bookmarks').get(old.id);
        req.onsuccess = () => {
          const encrypted = req.result.encrypted instanceof ArrayBuffer && !req.result.sentence;
          const tx = open.result.transaction('bookmarks', 'readwrite');
          tx.objectStore('bookmarks').put({ ...req.result, encrypted: new ArrayBuffer(0) }, old.id);
          tx.oncomplete = () => { open.result.close(); resolve(encrypted); };
        };
      };
    });
    const missing = await self.storageTest.readLibrary([old.id]);
    const cleared = await self.storageTest.clearBookmarks(missing.unreadableIds);
    const saved = await self.storageTest.addBookmark(old);
    return { plain, old, sealed, interrupted, missing, cleared, saved };
  });
  assert.deepEqual(result.plain, [result.old]);
  assert(result.interrupted);
  assert(result.sealed);
  assert.deepEqual(result.missing, { items: [], unreadableIds: [result.old.id] });
  assert(result.cleared);
  assert.deepEqual(result.saved, { saved: true, count: 1 });
});

test('replacing a provider stops active pages, releases previous grant and keeps saved text', async t => {
  const { settings, worker, page, visible, button } = await fixture(t, 'en-US');
  await page.locator('#second').click();
  await waitFor(() => visible('Bookmark'));
  await button('Bookmark');
  await waitFor(() => visible('✓ Saved'));
  await settings.bringToFront();
  await settings.locator('#replace').click();
  await worker.evaluate(() => { self.allowed.add('https://api.anthropic.com/*'); });
  await settings.locator('#secret').fill('sk-ant-api03-EXAMPLE');
  await settings.locator('#apply').click();
  await settings.locator('#registered').waitFor();
  const state = await worker.evaluate(async () => ({
    permissions: [...self.allowed], session: (await chrome.storage.session.get('session')).session,
    library: (await self.library.bookmarkIds()).length,
  }));
  assert.deepEqual(state.permissions, ['https://api.anthropic.com/*']);
  assert.deepEqual(state.session.pages, {});
  assert.equal(state.library, 1);
  assert(!state.session.connected);
});

test('closing a pending sentence or grammar panel frees the next word lookup', async t => {
  const { worker, page, visible, button } = await fixture(t, 'en-US');
  const word = async () => {
    await page.locator('#second').click();
    await waitFor(() => visible('land beside a river'));
  };
  await word();
  for (const grammar of [false, true]) {
    if (grammar) {
      await button('Rephrase in plain English');
      await waitFor(() => visible('Explain grammar'));
    }
    const calls = await worker.evaluate(() => { self.delay = null; return self.calls.length; });
    await button(grammar ? 'Explain grammar' : 'Rephrase in plain English');
    await waitFor(() => worker.evaluate(n => self.calls.length === n + 1, calls));
    await page.keyboard.press('Escape');
    await waitFor(() => worker.evaluate(n => self.aborts === n, grammar ? 2 : 1));
    await worker.evaluate(() => { self.delay = 1; });
    await word();
  }
});

test('permission removal aborts a pending request and deactivates the page', async t => {
  const { worker, page } = await fixture(t, 'en-US');
  await worker.evaluate(() => { self.delay = null; });
  await page.locator('#first').click();
  await waitFor(() => worker.evaluate(() => self.calls.length === 1));
  await worker.evaluate(() => self.revoke());
  await waitFor(() => worker.evaluate(async () => self.aborts === 1 &&
    !Object.keys((await chrome.storage.session.get('session')).session.pages).length));
  await page.locator('#second').click();
  await page.waitForTimeout(350);
  assert.equal(await worker.evaluate(() => self.calls.length), 1);
});

test('a sentence changed in place before preflight is never sent', async t => {
  const { worker, page } = await fixture(t, 'en-US');
  await worker.evaluate(() => {
    const send = chrome.tabs.sendMessage.bind(chrome.tabs);
    chrome.tabs.sendMessage = async (...args) => {
      if (args[1].type === 'confirm') await new Promise(resolve => { self.resume = resolve; });
      return send(...args);
    };
  });
  await page.locator('#second').click();
  await waitFor(() => worker.evaluate(() => !!self.resume));
  await page.locator('#first').evaluate(el => { el.nextSibling.textContent = ', Maya walked to the river and sat on its '; });
  await worker.evaluate(() => self.resume());
  await page.waitForTimeout(450);
  assert.equal(await worker.evaluate(() => self.calls.length), 0);
});

test('a failed panel reset cannot authorize a previous document with a new key', async t => {
  const { worker, page, settings } = await fixture(t, 'en-US');
  await settings.bringToFront();
  await settings.locator('#replace').click();
  await settings.locator('#secret').fill('sk-proj-REPLACEMENT');
  await worker.evaluate(() => {
    const set = chrome.storage.session.set.bind(chrome.storage.session);
    chrome.storage.session.set = async (...args) => {
      chrome.storage.session.set = set;
      throw new Error('Storage failure');
    };
  });
  await settings.locator('#apply').click();
  await settings.locator('#status.warning').waitFor();
  await page.bringToFront();
  await page.locator('#first').click();
  await waitFor(() => worker.evaluate(async () =>
    !Object.keys((await chrome.storage.session.get('session')).session.pages).length));
  assert.equal(await worker.evaluate(() => self.calls.length), 0);
});

test('a stale settings tab cannot replace another tab’s newly saved key', async t => {
  const { context, settings, worker } = await fixture(t, 'en-US');
  const other = await context.newPage();
  await other.goto(settings.url());
  await other.locator('#replace').click();
  await other.locator('#secret').fill('sk-proj-OLDER');
  await settings.bringToFront();
  await settings.locator('#replace').click();
  await settings.locator('#secret').fill('sk-proj-NEWER');
  await settings.locator('#apply').click();
  await settings.locator('#registered').waitFor();
  const saved = await credential(settings);
  await other.bringToFront();
  await other.locator('#registered').waitFor();
  assert.equal(await other.locator('#secret').inputValue(), '');
  assert.deepEqual(await credential(other), saved);
  assert.equal(await worker.evaluate(() => self.calls.length), 0);
});

test('partial bookmark export requires confirmation and leaves damaged rows intact', async t => {
  const { settings, worker, page, visible, button } = await fixture(t, 'en-US');
  await page.locator('#second').click();
  await waitFor(() => visible('Bookmark'));
  await button('Bookmark');
  await waitFor(() => visible('✓ Saved'));
  await worker.evaluate(() => new Promise(resolve => {
    const r = indexedDB.open('glosstap-bookmarks');
    r.onsuccess = () => {
      const tx = r.result.transaction('bookmarks', 'readwrite');
      const id = crypto.randomUUID();
      tx.objectStore('bookmarks').add({ id, encrypted: new ArrayBuffer(0) }, id);
      tx.oncomplete = () => { r.result.close(); resolve(); };
    };
  }));
  await settings.bringToFront();
  await settings.locator('#showBookmarks').click();
  await settings.locator('#partial').waitFor();
  assert.equal(await settings.locator('#items details').count(), 1);
  const download = settings.waitForEvent('download');
  settings.once('dialog', d => d.accept());
  await settings.locator('#csv').click();
  const csv = await readFile(await (await download).path(), 'utf8');
  assert.equal(csv.trimEnd().split('\n').length, 2);
  assert.equal(await worker.evaluate(async () => (await self.library.bookmarkIds()).length), 2);
});

test('keyboard cancellation clears the unsaved key and restores focus', async t => {
  const { settings } = await fixture(t, 'en-US');
  await settings.locator('#replace').press('Enter');
  assert(await settings.locator('#secret').evaluate(el => document.activeElement === el));
  await settings.locator('#secret').fill('sk-proj-UNSAVED');
  await settings.locator('#cancel').press('Enter');
  assert.equal(await settings.locator('#secret').inputValue(), '');
  assert(await settings.locator('#replace').evaluate(el => document.activeElement === el));
});

test('settings fit narrow screens in every interface language', async t => {
  const { settings } = await launch(t, source, 'en-US');
  await settings.setViewportSize({ width: 320, height: 640 });
  await settings.addInitScript(() => {
    chrome.i18n.getUILanguage = () => sessionStorage.ui || 'en';
  });
  const { choices, direction } = await import('../src/i18n/languages.ts');
  const overflow = [];
  for (const tag of choices) {
    // Keep the options URL unchanged for the worker's strict sender check.
    await settings.evaluate(tag => { sessionStorage.ui = tag; }, tag);
    await settings.reload();
    await settings.locator('#secret').waitFor();
    const state = await settings.evaluate(async () => {
      await document.fonts.ready;
      const root = document.documentElement;
      return { lang: root.lang, dir: root.dir, width: root.scrollWidth };
    });
    assert.equal(state.lang, tag);
    assert.equal(state.dir, direction(tag));
    if (state.width > 320) overflow.push([tag, state.width]);
  }
  assert.deepEqual(overflow, []);
});

test('long article uses current context after repeated DOM changes', async t => {
  const { page, context } = await fixture(t, 'en-US');
  const bundle = await build({ stdin: { contents: `
    import {selectAt} from './src/core/article.ts';
    window.lookup = selectAt;
  `, resolveDir: process.cwd() }, bundle: true, write: false });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(() => {
    const paragraphs = '<p>The river flowed through the forest. Maya sat down to rest.</p>'.repeat(1000);
    const target = document.querySelector('#second').closest('p');
    target.insertAdjacentHTML('beforebegin', paragraphs);
    target.insertAdjacentHTML('afterend', paragraphs);
    target.scrollIntoView({ block: 'center' });
  });
  const cdp = await context.newCDPSession(page);
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).usedSize;
  };
  const before = await heap();
  const stats = await page.evaluate(() => {
    const target = document.querySelector('#second');
    const previous = target.closest('p').previousElementSibling;
    const times = [];
    for (let i = 0; i < 100; i++) {
      previous.textContent = 'Maya rested near the river on day ' + i + '.';
      const rect = target.getBoundingClientRect();
      const start = performance.now();
      const { result } = window.lookup(rect.x + rect.width / 2, rect.y + rect.height / 2, false);
      times.push(performance.now() - start);
      if (result.previous.at(-1) !== previous.textContent ||
          result.start !== result.sentence.lastIndexOf('bank')) throw new Error('Stale or incorrect passage');
    }
    times.sort((a, b) => a - b);
    return { medianMs: times[49], p95Ms: times[94] };
  });
  t.diagnostic(JSON.stringify({ ...stats, heapDeltaBytes: await heap() - before }));
});

if (screenshots) for (const locale of ['en-US', 'ja']) {
  test('listing screenshots ' + locale, async t => {
    const { page, visible, settings, button } = await fixture(t, locale, true);
    const ja = locale === 'ja';
    const dir = 'output/playwright/' + (ja ? 'ja' : 'en');
    await mkdir(dir, { recursive: true });
    const capture = async (p, name) => {
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: dir + '/' + name + '.png' });
    };
    const save = async () => {
      await button(ja ? 'ブックマーク' : 'Bookmark');
      await waitFor(() => visible(ja ? '✓ 保存済み' : '✓ Saved'));
    };
    await page.locator('#second').click();
    await waitFor(() => visible(ja ? '川岸' : 'land beside a river'));
    await capture(page, '01-word');
    await save();
    await button(ja ? 'この文を訳す' : 'Rephrase in plain English');
    await waitFor(() => visible(ja ? '文法を解説' : 'Explain grammar'));
    await button(ja ? '文法を解説' : 'Explain grammar');
    await waitFor(() => visible(ja ? 'ブックマーク' : 'Bookmark'));
    await capture(page, '03-grammar');
    await save();
    await page.keyboard.press('Escape');
    await page.locator('#phrase').click();
    await waitFor(() => visible('looked up'));
    await capture(page, '02-phrase');
    await save();
    await settings.bringToFront();
    await settings.evaluate(() => window.scrollTo(0, 0));
    await settings.locator('#status:empty').waitFor({ state: 'attached' });
    await capture(settings, '04-settings');
    await settings.locator('#showBookmarks').click();
    await settings.locator('#items details').first().waitFor();
    await settings.locator('#items details').first().locator('summary').click();
    await capture(settings, '05-bookmarks');
  });
}

if (screenshots) test('small promotional tile', async t => {
  const browser = await chromium.launch({ executablePath: browserPath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 440, height: 280 } });
  const icon = await readFile('manifests/chrome/store128.png');
  await page.setContent(`
    <style>
      body { margin:0; background:#103f36; color:#fff; font:700 34px system-ui; }
      header { display:flex; align-items:center; margin:24px 32px 16px; letter-spacing:-1.4px; }
      img { width:62px; margin-right:6px; }
      article { margin:0 32px; background:#faf9f4; border-radius:14px; padding:22px 10px;
        text-align:center; font:26px Georgia,serif; color:#133e35; box-shadow:0 6px #85dbc0; }
      mark { background:#ffda92; color:inherit; padding:1px 3px; border-radius:4px; }
      aside { margin:16px auto 0; width:fit-content; background:#deefe8; border-radius:8px;
        padding:9px 16px; font:600 17px system-ui; }
    </style>
    <header><img src="data:image/png;base64,${icon.toString('base64')}">GlossTap</header>
    <article>She sat on the river <mark>bank</mark>.<aside>land beside a river</aside></article>
  `);
  await page.screenshot({ path: 'output/playwright/promo.png' });
});
