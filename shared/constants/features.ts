/**
 * Every feature that ships behind a flag (kb/standards/environments.md, "Feature flags").
 *
 * Add the key here AND in the feature's migration, switched off:
 *   insert into public.app_switches (key) values ('my_feature') on conflict (key) do nothing;
 * A test fails if one of the two is missing. Two weeks after a feature is on for everyone,
 * remove its key here and its checks, but leave the row: installed apps still ask.
 */
export const FEATURES = [
  /** The sideways "People you may know" row in Home and Search. */
  'people_row',
<<<<<<< HEAD
  /** The notification bell and its page in the web studio. */
  'web_notifications',
=======
  /** Song sponsorships: the sponsor and artist dashboards (ADR-0039). The server checks it too. */
  'sponsorships',
>>>>>>> 7750ce6 (feat(sponsorships): accounts, bookings, money record and settlement, switched off)
] as const satisfies readonly string[];

export type Feature = (typeof FEATURES)[number];
