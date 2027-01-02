/** What the sponsor pages work out from the data. No React, no network. */
import type { Day } from '../dash/calendarMonth';
import { addDays, dayText, daysText } from '../sponsorship/days';
import { AD_OPTIONS } from '../sponsorship/options';
import { ITEM_STATUS, requestStatus, type RequestStatus, type Status } from '../sponsorship/status';
import type { AdOption, Prices, RequestItem, SponsorshipRequest } from '../sponsorship/types';
import type { SongDates, SponsorAccount, SponsorSong } from './api';

export const hasPremium = (account: SponsorAccount, now = Date.now()) =>
  account.premium_until !== null && Date.parse(account.premium_until) > now;

/**
 * `new`: never paid, so only Premium and the company details are open. `ended`: premium is over,
 * but what was booked stays open. The server only says "no premium now", and a request could not
 * have been sent without it, so having one is what tells the two apart.
 */
export type Stage = 'new' | 'ended' | 'active';
export const stageOf = (premium: boolean, hasRequests: boolean): Stage =>
  premium ? 'active' : hasRequests ? 'ended' : 'new';

export type Page = 'home' | 'songs' | 'requests' | 'results' | 'wallet' | 'premium' | 'notifications' | 'company';
const ALWAYS_OPEN: readonly Page[] = ['premium', 'company'];
export const isLocked = (page: Page, stage: Stage) =>
  stage === 'new' ? !ALWAYS_OPEN.includes(page) : stage === 'ended' && page === 'songs';

// ── Requests ────────────────────────────────────────────────────────────────

export const isWaiting = (r: SponsorshipRequest) => r.phase === 'in_review' || r.phase === 'with_artist';
export const requestGroup = (r: SponsorshipRequest): 'waiting' | 'accepted' | 'closed' => {
  if (isWaiting(r)) return 'waiting';
  const status = requestStatus(r);
  return status === 'all_set' || status === 'partly' ? 'accepted' : 'closed';
};

export const optionsOf = (items: readonly RequestItem[]): AdOption[] =>
  AD_OPTIONS.filter(o => items.some(i => i.option === o));
export const datesOf = (items: readonly RequestItem[]) => daysText(items.map(i => i.date));
export const firstDate = (items: readonly RequestItem[]): Day =>
  items.reduce((first, i) => (i.date < first ? i.date : first), '9999-12-31');

export const isRunning = (i: RequestItem, today: Day) =>
  i.state === 'accepted' && !i.needs_review && i.date === today;
/**
 * The day is over or under way. A day that passed is settled by the server a little later. While
 * Livil is still finding out whether an ad ran, it does not count.
 */
export const hasRun = (i: RequestItem, today: Day) =>
  i.state === 'completed' || (i.state === 'accepted' && !i.needs_review && i.date <= today);

/** One date, in words that depend on the day. */
export function itemStatus(i: RequestItem, today: Day): Status {
  if (i.needs_review) return { tone: 'wait', icon: 'clock', text: 'Livil is checking' };
  if (i.state === 'accepted') {
    if (i.date > today) return { tone: 'info', icon: 'calendar', text: 'Booked' };
    return i.date === today
      ? { tone: 'info', icon: 'play', text: 'Running today' }
      : { tone: 'wait', icon: 'clock', text: 'Being confirmed' };
  }
  if (i.state === 'pending' && i.date < today) return { tone: 'neutral', icon: 'clock', text: 'No answer' };
  if (i.state === 'completed') return { tone: 'good', icon: 'check', text: 'Ran' };
  return ITEM_STATUS[i.state];
}

const sum = (items: readonly RequestItem[]) => items.reduce((n, i) => n + i.price_paise, 0);

/** Where the money of a request is. The three parts always add up to the total. */
export function moneyOf({ items }: Pick<SponsorshipRequest, 'items'>) {
  const hold = sum(items.filter(i => i.state === 'pending' || i.state === 'accepted'));
  const paid = sum(items.filter(i => i.state === 'completed'));
  const total = sum(items);
  return { total, hold, paid, back: total - hold - paid };
}

export type Step = { state: 'done' | 'now' | 'todo' | 'fail'; title: string; text: string };

/** From request to "All set!", or to where it stopped. */
export function stepsOf(r: SponsorshipRequest): Step[] {
  const on = (at: string | null | undefined) => (at ? dayText(indiaDay(at)) : '');
  const done = (title: string, text: string): Step => ({ state: 'done', title, text });
  const fail = (title: string, text = ''): Step => ({ state: 'fail', title, text });
  const todo = (title: string, text = ''): Step => ({ state: 'todo', title, text });

  const sent = done('Requested', on(r.created_at));
  const reviewed = done('Livil review', 'Your ad was approved');
  // How far it got before it ended.
  const past = r.reviewed_at ? [sent, reviewed] : [sent];
  const status = requestStatus(r);
  const ends: Record<RequestStatus, Step[]> = {
    review: [
      sent,
      { state: 'now', title: 'Livil review', text: 'Checking your ad' },
      todo('Artist’s answer', 'Next'),
      todo('All set!'),
    ],
    artist: [
      sent,
      reviewed,
      { state: 'now', title: 'Artist’s answer', text: 'Waiting for an answer' },
      todo('All set!'),
    ],
    all_set: [...past, done('Artist accepted', on(r.answered_at)), done('All set!', datesOf(r.items))],
    partly: [
      ...past,
      done('Artist accepted part', on(r.answered_at)),
      done('All set!', 'See the accepted dates below'),
    ],
    rejected_livil: [sent, fail('Rejected by Livil', on(r.reviewed_at))],
    rejected_artist: [...past, fail('Rejected by the artist', on(r.answered_at))],
    stopped: [...past, done('Artist accepted', on(r.answered_at)), fail('Stopped by Livil')],
    cancelled: [...past, fail('Cancelled by you')],
    expired: [...past, fail('No answer in time', 'All dates have passed')],
    song_removed: [
      ...past,
      ...(r.answered_at ? [done('Artist accepted', on(r.answered_at))] : []),
      fail('Song removed', 'It can no longer take ads'),
    ],
  };
  return ends[status];
}

/** The day in India a moment fell on. */
export const indiaDay = (iso: string): Day =>
  new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10);

// ── Songs ───────────────────────────────────────────────────────────────────

export type SongFilter = { search: string; kind: '' | 'audio' | 'video'; option: '' | AdOption; max: '' | '0' | '30000' | '50000' };
export const NO_FILTER: SongFilter = { search: '', kind: '', option: '', max: '' };

/** The cheapest ad of a song, or the price of the one that was filtered for. */
export function lowestPrice(prices: Prices, option: SongFilter['option'] = ''): number | null {
  if (option) return prices[option] ?? null;
  const all = Object.values(prices);
  return all.length > 0 ? Math.min(...all) : null;
}

/** What the server's search does, for the guide's example songs. */
export function searchSongs(songs: readonly SponsorSong[], search: string): SponsorSong[] {
  const words = search.trim().toLowerCase();
  return songs.filter(s => `${s.title}\n${s.artist_name}\n${s.artist_username}`.toLowerCase().includes(words));
}

/** Everything but the search, which the server does. */
export function filterSongs(songs: readonly SponsorSong[], f: Omit<SongFilter, 'search'>): SponsorSong[] {
  return songs.filter(s => {
    if (f.kind && s.media_kind !== f.kind) return false;
    const price = lowestPrice(s.prices, f.option);
    return price !== null && (!f.max || price <= Number(f.max));
  });
}

// ── Booking ─────────────────────────────────────────────────────────────────

export type Range = { start: Day; end: Day };

/** The first tap picks one day, a later day makes it a range, and anything else starts again. */
export function pickDay(range: Range | null, day: Day): Range {
  if (!range || range.start !== range.end || day <= range.start) return { start: day, end: day };
  return { start: range.start, end: day };
}

export function daysOf(range: Range | null): Day[] {
  const days: Day[] = [];
  if (range) for (let d = range.start; d <= range.end; d = addDays(d, 1)) days.push(d);
  return days;
}

export const isFree = (dates: SongDates, option: AdOption, day: Day) =>
  day >= dates.first_date && day <= dates.last_date && !dates.taken[option]?.includes(day);

export type BookingLine = { option: AdOption; days: Day[]; skipped: Day[]; price: number; total: number };

/** What each chosen ad costs, leaving out the days another sponsor already has. */
export function bookingLines(dates: SongDates, options: readonly AdOption[], range: Range | null): BookingLine[] {
  const wanted = daysOf(range);
  return AD_OPTIONS.filter(o => options.includes(o) && dates.prices[o] !== undefined).map(option => {
    const days = wanted.filter(d => isFree(dates, option, d));
    const price = dates.prices[option]!;
    return { option, days, skipped: wanted.filter(d => !days.includes(d)), price, total: price * days.length };
  });
}

/** "https://" is put in front of an address typed without it. */
export function cleanLink(typed: string): string {
  const link = typed.trim();
  return link && !/^[a-z][a-z0-9+.-]*:/i.test(link) ? `https://${link}` : link;
}

/** The same rule as `sponsorship_link_ok` in the database. */
export const isLink = (link: string) =>
  link.length <= 300 &&
  /^https:\/\/([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])([/?#][!#-;=?-[\]-~]*)?$/i.test(link);
export const LINK_HINT = 'Enter a full web address, such as https://example.com';
