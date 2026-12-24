import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createFeatureFlags, flagsAnswer } from '../../shared/services/featureFlags';
import type { Feature } from '../../shared/constants/features';
import { BACKEND } from '../../lib/env';
import { supabase } from '../../lib/supabase';
import { APP_VERSION_CODE } from '../constants/appVersion';

/** A dev build contains the feature being built, whatever its version number says. */
const BUILD = __DEV__ ? 2147483647 : APP_VERSION_CODE;
/** LT1 and production answer differently, so their saved answers must not mix. */
const stored = (key: string) => `${key}.${BACKEND.name}`;

const flags = createFeatureFlags({
  ask: async () => flagsAnswer(await supabase.rpc('feature_flags', { p_platform: Platform.OS, p_build: BUILD })),
  load: key => AsyncStorage.getItem(stored(key)),
  save: (key, value) => AsyncStorage.setItem(stored(key), value),
});

let started = false;
/** Once, on first use: an app with no flagged feature asks nothing. */
function start() {
  if (started) { return; }
  started = true;
  supabase.auth.onAuthStateChange((_event, session) => { void flags.setUser(session?.user.id ?? null); });
  AppState.addEventListener('change', state => { if (state === 'active') { void flags.refresh(); } });
}

/** Is this feature switched on for the person using the app? Off until the server says so. */
export function useFeature(feature: Feature): boolean {
  useEffect(start, []);
  return useSyncExternalStore(flags.subscribe, () => flags.isOn(feature));
}
