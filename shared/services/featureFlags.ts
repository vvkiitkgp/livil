/**
 * Which feature flags are on, for the app and the web (migration 20261224000000).
 *
 * Off unless the server said otherwise. The last real answer is kept per account, so a
 * feature that is on stays on offline, and a failed question never turns one off.
 */
import type { Feature } from '../constants/features';

const TTL_MS = 5 * 60 * 1000;
/** How soon a question that failed may be asked again. */
const RETRY_MS = 15 * 1000;

export type FlagDeps = {
  /** The flags that are on, or null when the question could not be asked. */
  ask: () => Promise<string[] | null>;
  load: (key: string) => Promise<string | null>;
  save: (key: string, value: string) => Promise<void>;
};

/** `data` and `error` as the feature_flags function returned them. */
export function flagsAnswer(res: { data: unknown; error: { code?: string } | null }): string[] | null {
  // PGRST202: no such function. The migration is not applied, so nothing can be on.
  if (res.error) return res.error.code === 'PGRST202' ? [] : null;
  return Array.isArray(res.data) ? res.data.filter((k): k is string => typeof k === 'string') : null;
}

export function createFeatureFlags({ ask, load, save }: FlagDeps) {
  let user: string | null = null;
  let on: ReadonlySet<string> = new Set();
  let nextAsk = 0;
  /** The account the running question is about. One question per account at a time. */
  let asking: string | null = null;
  const listeners = new Set<() => void>();
  const set = (keys: string[]) => {
    if (keys.length === on.size && keys.every(k => on.has(k))) return;
    on = new Set(keys);
    listeners.forEach(l => l());
  };
  const keyFor = (id: string) => `livil.features.v1.${id}`;

  /** Asks again if the last answer is old. Safe to call often. */
  async function refresh(): Promise<void> {
    const id = user;
    if (!id || asking === id || Date.now() < nextAsk) return;
    asking = id;
    const answer = await ask().catch(() => null);
    // Somebody else signed in meanwhile: this answer is not about them.
    if (user !== id) return;
    asking = null;
    nextAsk = Date.now() + (answer ? TTL_MS : RETRY_MS);
    if (!answer) return;
    set(answer);
    await save(keyFor(id), JSON.stringify(answer)).catch(() => {});
  }

  /** Call when somebody signs in, and with null when they sign out. */
  async function setUser(id: string | null): Promise<void> {
    if (id === user) return;
    user = id;
    asking = null;
    nextAsk = 0;
    set([]);
    if (!id) return;
    const fresh = refresh();
    const saved = await load(keyFor(id)).catch(() => null);
    // Only until the real answer is in.
    if (saved && user === id && asking === id) {
      try {
        const keys: unknown = JSON.parse(saved);
        if (Array.isArray(keys)) set(keys.filter((k): k is string => typeof k === 'string'));
      } catch { /* a damaged copy is no copy */ }
    }
    await fresh;
  }

  return {
    isOn: (feature: Feature) => on.has(feature),
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    refresh,
    setUser,
  };
}
