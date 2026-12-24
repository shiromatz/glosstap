import { request } from '../src/browser/api.ts';
import { defaultModels, providers, validSecret } from '../src/settings/preferences.ts';

const sentence = 'After visiting the bank, Maya took a shortcut to the river and sat on its bank.';
const start = sentence.lastIndexOf('bank');
const target = { sentence, previous: [], start, end: start + 4 };

export async function check(args, env, log = console.log) {
  const [choice, ...flags] = args;
  if (![...providers, 'all'].includes(choice) || new Set(flags).size !== flags.length ||
      flags.some(f => !['--live', '--fast'].includes(f)) || (choice === 'anthropic' && flags.includes('--fast'))) {
    log('Usage: npm run test:api -- openai|anthropic|all [--fast] [--live]');
    return 2;
  }
  const selected = choice === 'all' ? providers : [choice];
  const plan = selected.flatMap(provider => ['word', 'sentence', 'grammar'].map(kind => ({
    provider, kind, model: defaultModels[provider], fast: provider === 'openai' && flags.includes('--fast'),
  })));
  log(JSON.stringify({ live: flags.includes('--live'), maxRequests: plan.length, plan }));
  if (!flags.includes('--live')) return 0;

  const key = provider => env[provider.toUpperCase() + '_API_KEY'];
  for (const provider of selected) {
    if (!validSecret(provider, key(provider))) {
      log('Missing or invalid ' + provider.toUpperCase() + '_API_KEY');
      return 2;
    }
  }
  let knownUsd = 0;
  for (const step of plan) {
    const { result, usd, tokens } = await request(key(step.provider), target, step.kind, 'ja',
      { ...step, id: 'local-test' }, AbortSignal.timeout(30000));
    if (usd !== null) knownUsd += usd;
    // Print only validated answers and numeric usage. Never echo provider errors or request headers.
    log(JSON.stringify({ ...step, ...result, tokens, estimatedUsd: usd, knownUsd }));
    if ('error' in result || usd === null || !tokens) return 1;
  }
  return 0;
}

if (import.meta.main) process.exitCode = await check(process.argv.slice(2), process.env);
