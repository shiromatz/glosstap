import test from 'node:test';
import assert from 'node:assert/strict';
import { check } from '../scripts/check-api.mjs';
import { request } from '../src/browser/api.ts';
import { defaultModels, endpoints } from '../src/settings/preferences.ts';

const env = { OPENAI_API_KEY: 'sk-proj-EXAMPLE', ANTHROPIC_API_KEY: 'sk-ant-api03-EXAMPLE' };
const silent = () => {};
const live = ['openai', '--live'];

test('dry run, invalid flags and incomplete credentials never start a request', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.error());
  assert.equal(await check(['all'], {}, silent), 0);
  assert.equal(await check(['all', '--live'], { OPENAI_API_KEY: env.OPENAI_API_KEY }, silent), 2);
  assert.equal(await check(['anthropic', '--fast', '--live'], env, silent), 2);
  assert.equal(await check([...live, '--retry'], env, silent), 2);
  assert.equal(await check(live, { OPENAI_API_KEY: env.ANTHROPIC_API_KEY }, silent), 2);
  assert.equal(fetch.mock.callCount(), 0);
});

test('both providers use the extension request path for exactly three lookups each', async t => {
  const logs = [];
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    const openai = url === endpoints.openai;
    const body = JSON.parse(init.body);
    const input = JSON.parse(openai ? body.input : body.messages[0].content);
    const text = JSON.stringify({ text: '岸', uncertain: false,
      ...(input.target === 'bank' ? { phrase: null, meaning: null } : {}) });
    const usage = { input_tokens: 100, output_tokens: 10, input_tokens_details: { cached_tokens: 0 } };
    return Response.json(openai ? { usage, status: 'completed', service_tier: body.service_tier,
      output: [{ type: 'message', content: [{ type: 'output_text', text }] }] } :
      { usage, stop_reason: 'end_turn', content: [{ type: 'text', text }] });
  });
  assert.equal(await check(['all', '--live', '--fast'], env, line => logs.push(line)), 0);
  assert.equal(fetch.mock.callCount(), 6);
  for (const [i, call] of fetch.mock.calls.entries()) {
    const [url, init] = call.arguments;
    const provider = i < 3 ? 'openai' : 'anthropic';
    assert.equal(url, endpoints[provider]);
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
    const body = JSON.parse(init.body);
    assert.equal(body.model, defaultModels[provider]);
    assert.equal(body.service_tier, i < 3 ? 'fast' : undefined);
    assert.equal(init.headers.Authorization, i < 3 ? 'Bearer ' + env.OPENAI_API_KEY : undefined);
    assert.equal(init.headers['x-api-key'], i < 3 ? undefined : env.ANTHROPIC_API_KEY);
    const row = JSON.parse(logs[i + 1]);
    assert.deepEqual(row.tokens, { input: 100, output: 10 });
    assert.equal(row.kind, ['word', 'sentence', 'grammar'][i % 3]);
    assert.equal(row.estimatedUsd, (i < 3 ? 30 : 15) / 1e6);
  }
  assert.doesNotMatch(logs.join(''), /EXAMPLE/);
});

test('stop without retry or raw error details on provider and protocol failures', async t => {
  for (const [status, body, error] of [
    [401, { error: { message: env.OPENAI_API_KEY } }, 'auth'],
    [429, {}, 'rate'], [429, { error: { code: 'insufficient_quota' } }, 'billing'],
    [500, {}, 'unknown'], [200, { status: 'incomplete' }, 'incomplete'],
    [200, { output: [{ content: [{ type: 'refusal' }] }] }, 'rejected'], [200, null, 'invalid'],
  ]) {
    const logs = [];
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(body, { status }));
    assert.equal(await check(live, env, line => logs.push(line)), 1);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(JSON.parse(logs[1]).error, error);
    assert.doesNotMatch(logs.join(''), /EXAMPLE/);
    fetch.mock.restore();
  }
});

test('abort while reading JSON preserves timeout and cancellation', async t => {
  for (const [reason, error] of [['TimeoutError', 'timeout'], ['AbortError', 'cancelled']]) {
    const controller = new AbortController();
    const fetch = t.mock.method(globalThis, 'fetch', async () => ({
      ok: true, async json() {
        controller.abort(new DOMException('', reason));
        controller.signal.throwIfAborted();
      },
    }));
    const outcome = await request(env.OPENAI_API_KEY, { sentence: 'Maya smiled.', previous: [], start: 0, end: 4 },
      'word', 'ja', { provider: 'openai', model: defaultModels.openai, fast: false }, controller.signal);
    assert.deepEqual(outcome, { result: { error }, usd: null });
    fetch.mock.restore();
  }
});

test('a valid answer with unpriced usage stops before the next paid call', async t => {
  const logs = [];
  const text = JSON.stringify({ text: '川岸', uncertain: false, phrase: null, meaning: null });
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    stop_reason: 'end_turn', content: [{ type: 'text', text }],
    usage: { input_tokens: 100, output_tokens: 10, service_tier: 'unrecognized' },
  }));
  assert.equal(await check(['anthropic', '--live'], env, line => logs.push(line)), 1);
  assert.equal(fetch.mock.callCount(), 1);
  const row = JSON.parse(logs[1]);
  assert.equal(row.answer.text, '川岸');
  assert.equal(row.estimatedUsd, null);
});
