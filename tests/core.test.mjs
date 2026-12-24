import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { validTarget, pick } from '../src/core/text.ts';
import { apiError, parseAnswer, readingPrompt } from '../src/core/reading.ts';
import { bookmarkFrom, exportBookmarks } from '../src/core/bookmarks.ts';
import { payload, responseText, estimate } from '../src/core/provider-api.ts';
import { choices, uiLocale } from '../src/i18n/languages.ts';
import { catalogs } from '../src/i18n/messages.ts';
import { defaultModels, providers, validModel, validSecret } from '../src/settings/preferences.ts';

const sentence = 'She withdrew cash from the bank and sat on the river bank.';
const target = pick(sentence, sentence.lastIndexOf('bank'), false, ['It was sunny. She smiled. They left.']);
const answer = { text: 'shore', uncertain: false, phrase: null, meaning: null };

test('exact occurrence, two prior sentences and no inherited page metadata', () => {
  assert.deepEqual(target.previous, ['She smiled.', 'They left.']);
  assert.equal(validTarget(target, 'word'), true);
  assert.equal(validTarget({ ...target, url: 'page' }, 'word'), false);
  const input = JSON.parse(readingPrompt(target, 'word', 'ja').input);
  assert.equal(input.target, 'bank');
  assert.equal(input.before, sentence.slice(0, target.start));
  assert.equal(input.after, '.');
});

test('common words, long presses, hyphens, abbreviations and byte limits', () => {
  assert.equal(pick('The book.', 1, false), 'ignore');
  assert.equal(pick('The book.', 1, true).sentence, 'The book.');
  assert.equal(pick('Dr. Smith sailed.', 4, false).sentence, 'Dr. Smith sailed.');
  assert.equal(pick('Well-known.', 7, false).end, 10);
  assert.equal(pick('book' + 'あ'.repeat(6000), 0, true), 'tooLong');
  assert.deepEqual(pick('The book.', 4, false, ['z'.repeat(4100)]).previous, []);
  assert.equal(validTarget({ ...target, previous: ['z'.repeat(4100)] }, 'word'), false);
});

test('keep only phrases actually containing the clicked word', () => {
  for (const phrase of ['river bank', 'the bank']) {
    const value = parseAnswer(JSON.stringify({ ...answer, phrase, meaning: 'shore' }), target, 'word');
    assert.equal(value.phrase, phrase === 'river bank' ? phrase : undefined);
  }
  assert.equal(parseAnswer('<html>', target, 'word'), null);
});

test('provider requests, structured responses and prices', () => {
  const prompt = readingPrompt(target, 'word', 'en');
  const text = JSON.stringify(answer);
  const part = { type: 'text', text };
  const replies = {
    openai: { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
      usage: { input_tokens: 100, output_tokens: 10, input_tokens_details: { cached_tokens: 0 } }, service_tier: 'fast' },
    anthropic: { stop_reason: 'end_turn', content: [part], usage: { input_tokens: 100, output_tokens: 10 } },
  };
  for (const name of providers) {
    const model = defaultModels[name];
    const { body, headers } = payload(name, model, 'dummy-key', prompt, true);
    assert.equal(body.model, model);
    assert(!JSON.stringify(body).includes('dummy-key'));
    assert(JSON.stringify(headers).includes('dummy-key'));
    if (name !== 'anthropic') assert.equal(body.store, false);
    assert.equal(responseText(name, replies[name]), text);
    assert.equal(estimate(name, model, replies[name]), ({ openai: 30, anthropic: 15 })[name] / 1e6);
    assert.equal(estimate(name, 'unknown', replies[name]), null);
  }
});

test('reject administrator keys, login tokens and provider mismatches', () => {
  assert(!validSecret('openai', 'sk-admin-EXAMPLE'));
  assert(!validSecret('anthropic', 'sk-ant-admin01-EXAMPLE'));
  assert(!validSecret('anthropic', 'sk-ant-oat01-EXAMPLE'));
  assert(!validSecret('openai', 'sk-ant-api03-EXAMPLE'));
  assert(!validModel('sk-proj-EXAMPLE'));
  assert(validSecret('openai', 'sk-proj-EXAMPLE'));
  assert(validSecret('anthropic', 'sk-ant-api03-EXAMPLE'));
  for (const provider of providers) {
    assert(!validSecret(provider, 'unknown-EXAMPLE'));
    assert(!validSecret(provider, 'sk-ant-other-EXAMPLE'));
    assert(!validSecret(provider, 'sk-proj-'));
  }
});

test('distinguish provider restrictions, rate limits, credits and fast availability', () => {
  const failure = (status, error) => apiError(status, { error }, true);
  assert.equal(failure(401, { type: 'authentication_error', message: 'CORS requests are not allowed for this Organization' }), 'restricted');
  assert.equal(failure(400, { param: 'text.format' }), 'rejected');
  assert.equal(failure(400, { param: 'service_tier' }), 'fastUnavailable');
  assert.equal(failure(429, {}), 'rate');
  assert.equal(failure(429, { code: 'insufficient_quota' }), 'billing');
});

test('bookmarks omit preceding context and keep spreadsheet and markup text literal', () => {
  const item = bookmarkFrom(target, { kind: 'word', answer: { ...answer, text: '=123' }, language: 'en' }, 'en');
  assert(!('previous' in item));
  assert(exportBookmarks([item], 'csv').includes("'=123"));
  assert(exportBookmarks([{ ...item, answer: '<b>word</b>' }], 'md').includes('    <b>word</b>'));
});

test('every UI language has all strings and fits the Chrome summary limit', async () => {
  assert.equal(choices.length, 40);
  assert.equal((await readdir('src/i18n/locales')).length, choices.length);
  for (const tag of choices) {
    const pack = catalogs[tag];
    assert.deepEqual(Object.keys(pack).sort(), Object.keys(catalogs.en).sort(), tag);
    assert(Object.values(pack).every(s => typeof s === 'string' && s.trim()), tag);
    assert(pack.description.length <= 132, tag);
  }
  const manifest = JSON.parse(await readFile('manifests/chrome/manifest.json', 'utf8'));
  assert.equal(manifest.incognito, 'not_allowed');
  assert(!manifest.host_permissions);
  assert.equal(manifest.optional_host_permissions.length, providers.length);
});

test('localized onboarding and listing drafts identify both providers', async () => {
  for (const [tag, pack] of Object.entries(catalogs)) {
    for (const text of [pack.description, pack.keyNote]) {
      for (const provider of ['OpenAI', 'Anthropic']) assert(text.includes(provider), tag + ' ' + provider);
    }
    for (const text of Object.values(pack)) assert.doesNotMatch(text, /\uFFFD|Gemini/i, tag);
  }
  const drafts = (await readFile('docs/listings.md', 'utf8')).split(/^## /m).slice(1);
  assert.deepEqual(drafts.map(d => uiLocale(d.split(' ')[0])).sort(),
    choices.filter(tag => !['en', 'ja', 'ur'].includes(tag)).sort());
  for (const draft of drafts) {
    assert(draft.includes('OpenAI') && draft.includes('Anthropic'), draft.split('\n')[0]);
  }
});

test('site references resolve locally and both homepages have matching social metadata', async () => {
  const files = await readdir('docs');
  const root = 'https://shiromatz.com/glosstap/';
  for (const file of files.filter(name => name.endsWith('.html'))) {
    const html = await readFile('docs/' + file, 'utf8');
    for (const [, ref] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const url = new URL(ref, root + file);
      if (url.href.startsWith(root)) assert(files.includes(url.pathname.slice('/glosstap/'.length) || 'index.html'), ref);
    }
    if (!file.startsWith('index')) continue;
    const canonical = root + (file === 'index.html' ? '' : file);
    assert(html.includes('rel="canonical" href="' + canonical + '"'));
    assert(html.includes('property="og:url" content="' + canonical + '"'));
    const image = html.match(/property="og:image" content="([^"]+)"/)?.[1];
    assert(image?.startsWith(root) && files.includes(image.slice(root.length)));
  }
});
