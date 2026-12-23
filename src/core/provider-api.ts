import * as openai from '../openai/responses.ts';
import { defaultModels, type Provider } from '../settings/preferences.ts';
import { record } from './text.ts';
import type { readingPrompt } from './reading.ts';

type Prompt = ReturnType<typeof readingPrompt>;
type Payload = { headers: Record<string, string>; body: object };

export function payload(provider: Provider, model: string, secret: string, prompt: Prompt, fast: boolean): Payload {
  const { instructions, input, schema, maxTokens } = prompt;
  switch (provider) {
    case 'openai':
      return { headers: { Authorization: 'Bearer ' + secret }, body: openai.requestBody(prompt, model, fast) };
    case 'anthropic':
      return {
        headers: {
          'x-api-key': secret, 'anthropic-version': '2026-10-21',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: {
          model, max_tokens: maxTokens, system: instructions, messages: [{ role: 'user', content: input }],
          output_config: { format: { type: 'json_schema', schema },
            ...(model === defaultModels.anthropic ? { effort: 'low' } : {}) },
        },
      };
    case 'gemini':
      return {
        headers: { 'x-goog-api-key': secret, 'Api-Revision': '2026-05-20' },
        body: {
          model, input, system_instruction: instructions, store: false,
          generation_config: { max_output_tokens: maxTokens },
          response_format: { type: 'text', mime_type: 'application/json', schema },
        },
      };
  }
}

function singleText(parts: unknown): unknown {
  if (!Array.isArray(parts)) return null;
  const text = parts.filter(item => record(item) && item.type === 'text');
  return text.length === 1 ? text[0].text : null;
}

export function responseText(provider: Provider, response: unknown) {
  if (!record(response)) return null;
  switch (provider) {
    case 'openai': return openai.responseText(response);
    case 'anthropic': return response.stop_reason === 'end_turn' ? singleText(response.content) : null;
    case 'gemini': {
      if (response.status !== 'completed' || !Array.isArray(response.steps)) return null;
      const outputs = response.steps.filter(item => record(item) && item.type === 'model_output');
      return outputs.length === 1 ? singleText(outputs[0].content) : null;
    }
  }
}

const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

// Published standard text rates per million tokens. Never price an unknown model as a default.
export function estimate(provider: Provider, model: string, response: unknown): number | null {
  if (model !== defaultModels[provider] || !record(response) || !record(response.usage)) return null;
  if (response.model && response.model !== model &&
      !(typeof response.model === 'string' && response.model.startsWith(model + '-') &&
        /^\d{4}-?\d{2}-?\d{2}$/.test(response.model.slice(model.length + 1)))) return null;
  const usage = response.usage;
  if (provider === 'openai') return openai.estimate(response);
  if (provider === 'anthropic') {
    // https://platform.claude.com/docs/en/about-claude/pricing
    const { input_tokens: input, output_tokens: output, cache_read_input_tokens: read = 0,
      cache_creation_input_tokens: writes = 0, cache_creation: detail } = usage;
    if (!count(input) || !count(output) || !count(read) || !count(writes) || input + read + writes > 100000 ||
        (usage.speed && usage.speed !== 'standard') || (usage.service_tier && usage.service_tier !== 'standard')) return null;
    const hour = record(detail) ? detail.ephemeral_1h_input_tokens : 0;
    if (!count(hour) || hour > writes || (writes && !record(detail))) return null;
    return (input * 0.10 + output * 0.50 + read * 0.01 + (writes - hour) * 0.125 + hour * 0.20) / 1e6;
  }
  // https://aistudio.google.com/docs/models/gemini-3.5-flash-lite#pricing
  const { total_input_tokens: input, total_output_tokens: output,
    total_cached_tokens: cached = 0, total_thought_tokens: thoughts = 0 } = usage;
  if (!count(input) || !count(output) || !count(cached) || !count(thoughts) || cached > input) return null;
  return ((input - cached) * 0.30 + cached * 0.03 + (output + thoughts) * 2.50) / 1e6;
}
