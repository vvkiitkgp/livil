import {DEV_TARGET} from './devTarget';

/**
 * The two backends (ADR-0038). `prod` holds real users. `lt1` is the disposable test one.
 * Both keys are public by design: row-level security is what protects the data.
 */
export const BACKENDS = {
  prod: {
    name: 'prod',
    url: 'https://fqzrmqnlgjeuxzinbqvs.supabase.co',
    anonKey:
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZxenJtcW5sZ2pldXh6aW5icXZzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM0MjQwNDYsImV4cCI6MjA5OTAwMDA0Nn0.lM3_oFmNmNL9vyjI1bAuBON_P1rAJolgocB0HWmDCmo',
  },
  lt1: {
    name: 'lt1',
    url: 'https://dvgbjwhdwlpfltazawkb.supabase.co',
    anonKey: 'sb_publishable_KFC0WNPSnCrKrrGT4eycyg_Ic9_i1El',
  },
} as const;

export type Backend = (typeof BACKENDS)[keyof typeof BACKENDS];

/** A release build is always production. A dev build with an unknown target stops, never guesses. */
export function pickBackend(isDev: boolean, target: string): Backend {
  if (!isDev || target === 'prod') { return BACKENDS.prod; }
  if (target === 'lt1') { return BACKENDS.lt1; }
  throw new Error(`Unknown backend "${target}" in lib/devTarget.ts`);
}

/** supabase-js's own default key, so production logins stay where shipped apps saved them. */
export const authStorageKeyFor = (url: string) =>
  `sb-${new RegExp('^https://([^.]+)').exec(url)?.[1]}-auth-token`;

export const BACKEND = pickBackend(__DEV__, DEV_TARGET);
