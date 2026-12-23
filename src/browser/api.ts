import type { Target, Kind } from '../core/text.ts';
import { apiError, parseAnswer, readingPrompt, type Result } from '../core/reading.ts';
import { estimate, responseText, payload } from '../core/provider-api.ts';
import { record } from '../core/text.ts';
import { endpoints, supportsFast, type Connection } from '../settings/preferences.ts';

export type Outcome = { result: Result; usd: number | null };

export async function request(secret: string, target: Target, kind: Kind, language: string, connection: Connection,
  signal: AbortSignal): Promise<Outcome> {
  try {
    const { provider, model } = connection;
    const fast = connection.fast && supportsFast(provider, model);
    const data = payload(provider, model, secret, readingPrompt(target, kind, language), fast);
    const response = await fetch(endpoints[provider], {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...data.headers },
      redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      signal,
      body: JSON.stringify(data.body),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      return { result: { error: apiError(response.status, body, fast) }, usd: null };
    }
    if (record(body) && (body.status === 'incomplete' || body.stop_reason === 'max_tokens')) {
      return { result: { error: 'incomplete' }, usd: estimate(provider, model, body) };
    }
    if (record(body) && (body.stop_reason === 'refusal' || (Array.isArray(body.output) &&
        body.output.some(part => Array.isArray(part?.content) && part.content.some((p: unknown) => record(p) && p.type === 'refusal'))))) {
      return { result: { error: 'rejected' }, usd: estimate(provider, model, body) };
    }
    const answer = parseAnswer(responseText(provider, body), target, kind);
    const result: Result = answer ? { answer, language } : { error: 'invalid' };
    return { result, usd: estimate(provider, model, body) };
  } catch {
    const error = signal.reason?.name === 'TimeoutError' ? 'timeout' : navigator.onLine === false ? 'offline' : 'unknown';
    return { result: { error }, usd: null };
  }
}
