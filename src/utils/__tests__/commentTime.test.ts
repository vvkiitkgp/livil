/** The time beside a comment's author: "just now" for its first minute, then 1m, 2h, 3d… */

import { relativeTime, relativeTimeAgo } from '../../utils/commentTime';

const NOW = Date.parse('2026-10-17T12:00:00Z');
const ago = (sec: number) => new Date(NOW - sec * 1000).toISOString();

it('says "just now" for the whole first minute', () => {
  expect(relativeTime(ago(0), NOW)).toBe('just now');
  expect(relativeTime(ago(14), NOW)).toBe('just now');
  expect(relativeTime(ago(59), NOW)).toBe('just now');
});

it('then minutes, hours and days, as before', () => {
  expect(relativeTime(ago(60), NOW)).toBe('1m');
  expect(relativeTime(ago(2 * 3600), NOW)).toBe('2h');
  expect(relativeTime(ago(3 * 86400), NOW)).toBe('3d');
});

it('a time a little in the future (clock skew) is "just now", not negative', () => {
  expect(relativeTime(new Date(NOW + 5000).toISOString(), NOW)).toBe('just now');
});

it('post cards add "ago", but never to "just now" or an unreadable date', () => {
  expect(relativeTimeAgo(ago(30), NOW)).toBe('just now');
  expect(relativeTimeAgo(ago(7 * 3600), NOW)).toBe('7h ago');
  expect(relativeTimeAgo(ago(86400), NOW)).toBe('1d ago');
  expect(relativeTimeAgo(ago(7 * 86400), NOW)).toBe('1w ago');
  expect(relativeTimeAgo('not a date', NOW)).toBe('');
});

it('never says "0mo" or "0y" in the gaps between units', () => {
  const day = 86400;
  expect(relativeTime(ago(27 * day), NOW)).toBe('3w');
  expect(relativeTime(ago(28 * day), NOW)).toBe('1mo');
  expect(relativeTime(ago(29 * day), NOW)).toBe('1mo');
  expect(relativeTime(ago(30 * day), NOW)).toBe('1mo');
  expect(relativeTime(ago(359 * day), NOW)).toBe('11mo');
  expect(relativeTime(ago(360 * day), NOW)).toBe('1y');
  expect(relativeTime(ago(364 * day), NOW)).toBe('1y');
  expect(relativeTime(ago(365 * day), NOW)).toBe('1y');
  for (let d = 0; d < 800; d++) {
    expect(relativeTime(ago(d * day), NOW)).not.toMatch(/^0/);
  }
});
