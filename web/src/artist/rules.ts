/**
 * What a sponsorship request means to the artist, worked out from its items.
 *
 * The server decides and re-checks everything (ADR-0039). This only decides what to show and what
 * can be ticked, so it errs on the side of offering less. Days are India dates, like the server's.
 */
import type { AdOption, RequestItem, SponsorshipRequest } from '../sponsorship/types';
import type { Tone } from '../dash/parts';
import type { IconName } from '../dash/Icon';

/** One ad on one day, as the artist sees it. */
export type Cell =
  | 'open' // can be accepted
  | 'locked' // another sponsor has the place, and the artist is on the free plan
  | 'missed' // the day is over and nobody answered
  | 'booked'
  | 'today'
  | 'settling' // the day is over; the job that pays it has not run yet
  | 'checking' // Livil has to decide who gets the money
  | 'paid'
  | 'declined'
  | 'cancelled'
  | 'withdrawn' // Livil took the ad back before an answer
  | 'refunded' // the song went away or cannot earn
  | 'stopped'; // Livil stopped an accepted ad

export function cellOf(r: SponsorshipRequest, i: RequestItem, today: string): Cell {
  switch (i.state) {
    case 'pending':
      if (i.date < today) return 'missed';
      if (r.phase !== 'with_artist') return 'cancelled';
      return i.taken ? 'locked' : 'open';
    case 'accepted':
      if (i.needs_review) return 'checking';
      return i.date < today ? 'settling' : i.date === today ? 'today' : 'booked';
    case 'completed':
      return 'paid';
    case 'declined':
      return 'declined';
    case 'cancelled':
      return 'cancelled';
    case 'expired':
      return 'missed';
    case 'ad_rejected':
      return 'withdrawn';
    case 'song_removed':
      return 'refunded';
    case 'stopped':
      return 'stopped';
  }
}

export type Status =
  | 'waiting'
  | 'accepted'
  | 'part'
  | 'rejected'
  | 'cancelled'
  | 'missed'
  | 'withdrawn'
  | 'removed'
  | 'stopped';

const LIVE: readonly Cell[] = ['booked', 'today', 'settling', 'checking'];

export function statusOf(r: SponsorshipRequest, today: string): Status {
  const cells = r.items.map(i => cellOf(r, i, today));
  const some = (...k: Cell[]) => cells.some(c => k.includes(c));
  switch (r.phase) {
    case 'in_review': // never sent to the artist; here so the list is complete
    case 'with_artist':
      return some('open', 'locked') ? 'waiting' : some('refunded') ? 'removed' : 'missed';
    case 'rejected':
      return 'withdrawn';
    case 'cancelled':
      return 'cancelled';
    case 'closed':
      return some('refunded') ? 'removed' : some('missed') ? 'missed' : 'cancelled';
    case 'answered':
      // After an answer nothing is pending, so a refunded or stopped date was one they accepted.
      if (!some(...LIVE, 'paid', 'refunded', 'stopped')) return 'rejected';
      if (some('refunded')) return 'removed';
      if (some('stopped')) return 'stopped';
      return some('declined', 'missed') ? 'part' : 'accepted';
  }
}

/** Which tab of the Requests page it belongs to. */
export function groupOf(r: SponsorshipRequest, today: string): 'waiting' | 'accepted' | 'closed' {
  const status = statusOf(r, today);
  if (status === 'waiting') return 'waiting';
  const running = r.items.some(i => LIVE.includes(cellOf(r, i, today)));
  return running || status === 'accepted' || status === 'part' ? 'accepted' : 'closed';
}

export const STATUS: Record<Status, { tone: Tone; icon: IconName; label: string }> = {
  waiting: { tone: 'wait', icon: 'clock', label: 'Needs your answer' },
  accepted: { tone: 'good', icon: 'check', label: 'Accepted' },
  part: { tone: 'good', icon: 'check', label: 'Partly accepted' },
  rejected: { tone: 'neutral', icon: 'close', label: 'You rejected' },
  cancelled: { tone: 'neutral', icon: 'close', label: 'Cancelled by sponsor' },
  missed: { tone: 'neutral', icon: 'clock', label: 'Dates passed' },
  withdrawn: { tone: 'neutral', icon: 'close', label: 'Withdrawn by Livil' },
  removed: { tone: 'bad', icon: 'warning', label: 'Song removed or cannot earn' },
  stopped: { tone: 'bad', icon: 'warning', label: 'Ad stopped by Livil' },
};

/** `free` is for an ad offered at ₹0, where no money ever moves. */
export function cellLabel(c: Cell, free: boolean): { tone: Tone; icon: IconName; label: string } {
  switch (c) {
    case 'open':
      return { tone: 'wait', icon: 'clock', label: 'Waiting' };
    case 'locked':
      return { tone: 'neutral', icon: 'lock', label: 'Needs premium' };
    case 'missed':
      return { tone: 'neutral', icon: 'clock', label: 'No answer' };
    case 'booked':
      return { tone: 'info', icon: 'calendar', label: 'Booked' };
    case 'today':
      return { tone: 'info', icon: 'play', label: 'Running today' };
    case 'settling':
      return { tone: 'info', icon: 'clock', label: free ? 'Finished' : 'Paid soon' };
    case 'checking':
      return { tone: 'wait', icon: 'clock', label: 'Livil is checking' };
    case 'paid':
      return { tone: 'good', icon: 'check', label: free ? 'Finished' : 'Paid to you' };
    case 'declined':
      return { tone: 'neutral', icon: 'close', label: 'Not accepted' };
    case 'cancelled':
      return { tone: 'neutral', icon: 'close', label: 'Cancelled' };
    case 'withdrawn':
      return { tone: 'neutral', icon: 'close', label: 'Withdrawn by Livil' };
    case 'refunded':
      return { tone: 'neutral', icon: 'close', label: free ? 'Did not run' : 'Refunded to sponsor' };
    case 'stopped':
      return { tone: 'bad', icon: 'warning', label: 'Stopped by Livil' };
  }
}

export const itemsIn = (r: SponsorshipRequest, today: string, ...kinds: Cell[]) =>
  r.items.filter(i => kinds.includes(cellOf(r, i, today)));

/** Accepted and not yet paid. */
export const comingUp = (r: SponsorshipRequest, today: string) => itemsIn(r, today, ...LIVE);

export const total = (items: readonly RequestItem[]) =>
  items.reduce((sum, i) => sum + i.price_paise, 0);

/** The last day to answer about the first date still open. */
export function answerBy(r: SponsorshipRequest, today: string): string | null {
  const days = itemsIn(r, today, 'open', 'locked').map(i => i.date).sort();
  return days[0] ?? null;
}

const OPTION_ORDER: readonly AdOption[] = ['cover', 'pill', 'notification', 'preroll'];

/** The ad options of these items, always in the same order. */
export function optionsIn(items: readonly RequestItem[]): AdOption[] {
  return OPTION_ORDER.filter(o => items.some(i => i.option === o));
}

export function byOption(items: readonly RequestItem[]): [AdOption, RequestItem[]][] {
  return optionsIn(items).map(o => [o, items.filter(i => i.option === o)]);
}

const samePlace = (a: RequestItem, b: RequestItem) =>
  a.option === b.option && a.date === b.date;

/** Names a song even after it is deleted, when only its title is left. */
export const songKey = (r: Pick<SponsorshipRequest, 'track_id' | 'song_title'>) =>
  r.track_id ?? `deleted:${r.song_title}`;

/** The requests already accepted for the same ad, song and day as any of `items`. */
export function holdersOf(
  r: SponsorshipRequest,
  items: readonly RequestItem[],
  all: readonly SponsorshipRequest[],
): SponsorshipRequest[] {
  return all.filter(
    x =>
      x.id !== r.id &&
      songKey(x) === songKey(r) &&
      x.items.some(
        i => (i.state === 'accepted' || i.state === 'completed') && items.some(j => samePlace(i, j)),
      ),
  );
}

/** Other waiting requests that want any of `items` too. On the free plan only one can have it. */
export function rivalsOf(
  r: SponsorshipRequest,
  items: readonly RequestItem[],
  all: readonly SponsorshipRequest[],
  today: string,
): { request: SponsorshipRequest; items: RequestItem[] }[] {
  return all.flatMap(x => {
    if (x.id === r.id || songKey(x) !== songKey(r)) return [];
    const wanted = itemsIn(x, today, 'open').filter(i => items.some(j => samePlace(i, j)));
    return wanted.length > 0 ? [{ request: x, items: wanted }] : [];
  });
}

// ── Prices ──────────────────────────────────────────────────────────────────

/** Only the digits of whole rupees. Paise go, or "300.50" would read as 30050. */
export const rupeeDigits = (text: string) => text.replace(/\..*$/s, '').replace(/\D/g, '');

/** Whole rupees as typed. Null is an empty box: the ad is not offered. */
export function parseRupees(text: string): number | null {
  const digits = rupeeDigits(text);
  return digits === '' ? null : Number(digits) * 100;
}

export const rupeesText = (paise: number | null | undefined) =>
  paise === null || paise === undefined ? '' : String(paise / 100);

// ── Who can earn ────────────────────────────────────────────────────────────

export type ArtistMe = {
  verified: boolean;
  people: number;
  /** Null: Livil has not decided the number yet, so nobody can earn. */
  people_needed: number | null;
  eligible: boolean;
  premium_until: string | null;
};

export type EarnPage = 'songs' | 'requests' | 'calendar' | 'wallet' | 'premium';

/**
 * Someone who already had bookings keeps seeing them, and their money, after losing the badge or
 * dropping below the number. Only new business closes.
 */
export function isLocked(page: EarnPage, me: ArtistMe, hasHistory: boolean): boolean {
  if (me.eligible) return false;
  return !(hasHistory && (page === 'requests' || page === 'calendar' || page === 'wallet'));
}

/** "the verified badge and 36 more people" */
export function stillNeeded(me: ArtistMe): string {
  const parts: string[] = [];
  if (!me.verified) parts.push('the verified badge');
  if (me.people_needed !== null && me.people < me.people_needed) {
    const n = me.people_needed - me.people;
    parts.push(`${n.toLocaleString()} more ${n === 1 ? 'person' : 'people'}`);
  }
  return parts.join(' and ');
}

// ── Calendar ────────────────────────────────────────────────────────────────

export type DayKind = 'booked' | 'waiting' | 'done';
export type DayEntry = { request: SponsorshipRequest; kind: DayKind; items: RequestItem[] };

const DAY_KINDS: [DayKind, Cell[]][] = [
  ['booked', ['booked', 'today', 'settling', 'checking']],
  ['done', ['paid']],
  ['waiting', ['open', 'locked']],
];

/** Who is on each day: accepted first, then waiting. One entry per request and kind. */
export function daysOf(
  requests: readonly SponsorshipRequest[],
  today: string,
): Map<string, DayEntry[]> {
  const days = new Map<string, DayEntry[]>();
  for (const [kind, cells] of DAY_KINDS) {
    for (const request of requests) {
      const perDay = new Map<string, RequestItem[]>();
      for (const i of itemsIn(request, today, ...cells)) {
        perDay.set(i.date, [...(perDay.get(i.date) ?? []), i]);
      }
      for (const [date, items] of perDay) {
        days.set(date, [...(days.get(date) ?? []), { request, kind, items }]);
      }
    }
  }
  return days;
}
