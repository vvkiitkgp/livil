import { useEffect, useSyncExternalStore } from 'react';
import type { Feature } from '@shared/constants/features';
import { createFeatureFlags, flagsAnswer } from '@shared/services/featureFlags';
import { supabase } from '../supabase';

const flags = createFeatureFlags({
  ask: async () => flagsAnswer(await supabase.rpc('feature_flags', { p_platform: 'web' })),
  load: async key => localStorage.getItem(key),
  save: async (key, value) => localStorage.setItem(key, value),
});

let started = false;
/** Once, on first use: a page with no flagged feature asks nothing. */
function start() {
  if (started) return;
  started = true;
  supabase.auth.onAuthStateChange((_event, session) => { void flags.setUser(session?.user.id ?? null); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void flags.refresh(); });
}

/** Is this feature switched on for the person signed in? Off until the server says so. */
export function useFeature(feature: Feature): boolean {
  useEffect(start, []);
  return useSyncExternalStore(flags.subscribe, () => flags.isOn(feature));
}
