import { storageFailure } from './database.ts';
import type { Usage } from '../settings/preferences.ts';

export type Page = { documentId: string; connectionId: string; token: string };
export type Session = {
  pages: Record<number, Page>;
  connected?: boolean;
  usage?: Usage & { id: string };
};

async function initialize() {
  const accessLevel = 'TRUSTED_CONTEXTS' as const;
  // Chrome 128 only supports setAccessLevel on session. Keep local limited
  // to the language preference. Never relax access to page tokens in session.
  await Promise.all([chrome.storage.local.setAccessLevel?.({ accessLevel }),
    chrome.storage.session.setAccessLevel({ accessLevel })]).catch(storageFailure);
  const { session } = await chrome.storage.session.get('session').catch(storageFailure);
  return (session ?? { pages: {} }) as Session;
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
  return chrome.storage.session.set({ session }).catch(storageFailure);
}

export function usageFor(state: Session, id: string) {
  if (state.usage?.id !== id) {
    delete state.connected;
    state.usage = { id, usd: 0, unknown: 0 };
  }
  return state.usage;
}
