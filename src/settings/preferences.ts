export const consentVersion = 2;
export const providers = ['openai', 'anthropic', 'gemini'] as const;
export type Provider = typeof providers[number];
export const names = { openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Google Gemini' };
export const endpoints = {
  openai: 'https://api.openai.com/v1/responses',
  anthropic: 'https://api.anthropic.com/v1/messages',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/interactions',
};
export const origins = (provider: Provider) => ({ origins: [new URL(endpoints[provider]).origin + '/*'] });
export const defaultModels = {
  openai: 'gpt-6-luna',
  anthropic: 'claude-haiku-5-5',
  gemini: 'gemini-3.5-flash-lite',
};
export const isProvider = (value: unknown): value is Provider => providers.some(p => p === value);
// Prefixes are local hints, never a reason to test the key against several APIs.
export function detectProvider(value: string): Provider | undefined {
  if (value.startsWith('sk-ant-')) return 'anthropic';
  if (/^(AIza|AQ\.)/.test(value)) return 'gemini';
  if (/^sk-(?:proj-|svcacct-|[a-zA-Z0-9]+$)/.test(value)) return 'openai';
}

export function validSecret(provider: Provider, value: unknown): value is string {
  if (typeof value !== 'string' || !/^[!-~]{8,512}$/.test(value) || /^(?:sk-admin-|sk-ant-(?:admin|oat))/i.test(value)) return false;
  const hint = detectProvider(value);
  return !hint || provider === hint;
}
export const validModel = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value) && !/^(sk-|AIza|AQ\.)/i.test(value);

export type Connection = { consent?: number; id: string; provider: Provider; model: string; fast: boolean };
export type Usage = { usd: number; unknown: number };
export type Settings = Usage & {
  connection: Connection | null; legacy: Provider[]; language: string; unreadable: boolean; permitted: boolean; connected: boolean;
};
export const supportsFast = (provider: Provider, model: string) =>
  provider === 'openai' && model === defaultModels.openai;
