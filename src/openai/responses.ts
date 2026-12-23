import { record } from '../core/text.ts';
import type { readingPrompt } from '../core/reading.ts';
import { defaultModels } from '../settings/preferences.ts';

export function requestBody(prompt: ReturnType<typeof readingPrompt>, model: string, fast: boolean) {
  const { instructions, input, schema, maxTokens } = prompt;
  return {
    model, input, instructions, store: false, background: false, service_tier: fast ? 'fast' : 'default',
    max_output_tokens: maxTokens,
    ...(model === defaultModels.openai ? { reasoning: { effort: 'none' }, prompt_cache_options: { mode: 'explicit' } } : {}),
    text: { format: { type: 'json_schema', name: 'reading', strict: true, schema } },
  };
}

export function responseText(response: Record<string, unknown>): unknown {
  if (response.status !== 'completed' || !Array.isArray(response.output)) return null;
  const messages = response.output.filter(item => record(item) && item.type === 'message');
  const parts = messages[0]?.content;
  return messages.length === 1 && Array.isArray(parts) && parts.length === 1 && parts[0]?.type === 'output_text'
    ? parts[0].text : null;
}

const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

// USD per million tokens. https://developers.openai.com/api/docs/models/gpt-6-luna
export function estimate(response: unknown): number | null {
  if (!record(response) || !record(response.usage)) return null;
  const { service_tier: tier, usage } = response;
  const rate = tier === 'default' ? 1 : tier === 'fast' || tier === 'priority' ? 2 : tier === 'flex' ? 0.5 : 0;
  const { input_tokens: input, output_tokens: output, input_tokens_details: details } = usage;
  if (!rate || !count(input) || !count(output) || !record(details)) return null;
  const { cached_tokens: cached, cache_write_tokens: writes = 0, cache_write_tokens_details: split } = details;
  if (!count(cached) || !count(writes) || cached + writes > input) return null;
  let long = 0;
  if (split != null) {
    if (!record(split) || !count(split.ttl_12h_tokens) || !count(split.ttl_30m_tokens) ||
        split.ttl_12h_tokens + split.ttl_30m_tokens !== writes) return null;
    long = split.ttl_12h_tokens;
  } else if (writes) return null;
  return rate * (0.10 * (input - cached - writes) + 0.01 * cached + 0.125 * (writes + long) + 0.50 * output) / 1e6;
}
