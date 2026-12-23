import type { Usage } from '../settings/preferences.ts';

export type Page = { documentId: string; token: string };
export type Session = {
  pages: Record<number, Page>;
  usage?: Usage & { id: string };
  lastRequest: number;
};

async function initialize() {
  const accessLevel = 'TRUSTED_CONTEXTS' as const;
  await Promise.all([chrome.storage.local.setAccessLevel({ accessLevel }),
    chrome.storage.session.setAccessLevel({ accessLevel })]);
  const { session } = await chrome.storage.session.get('session');
  return (session ?? { pages: {}, lastRequest: 0 }) as Session;
}

// Only the worker mutates the session. Network promises are returned inside a
// wrapper so a slow fetch never blocks dismissal, deletion or navigation.
let ready = initialize();
export function serial<T>(work: (state: Session) => Promise<T>) {
  const current = ready;
  const result = current.then(work);
  ready = result.then(() => current, () => initialize());
  return result;
}

export function save(session: Session) {
  return chrome.storage.session.set({ session });
}

export function usageFor(state: Session, id: string) {
  if (state.usage?.id !== id) state.usage = { id, usd: 0, unknown: 0 };
  return state.usage;
}
