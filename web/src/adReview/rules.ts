import type { Day } from '../dash/calendarMonth';
import type { IconName } from '../dash/Icon';
import { addDays, dayText } from '../sponsorship/days';
import { errorCode } from '../sponsorship/errors';
import type { AdForReview } from './api';

/** The queue says no to anyone who is not ops. */
export const isRefused = (error: unknown) => errorCode(error) === 'not_authorised';

/** The database's own limit: 10 seconds, and the half second an encoder can add. */
const MAX_SECONDS = 10.5;

export const isTooLong = (seconds: number) => seconds > MAX_SECONDS;

export const totalOf = (ad: Pick<AdForReview, 'items'>) =>
  ad.items.reduce((sum, i) => sum + i.price_paise, 0);

/** The first date that can still run. `urgent` needs a label; null means every date is over. */
export function firstDate(
  { items }: Pick<AdForReview, 'items'>,
  today: Day,
): { text: string; urgent: boolean } | null {
  const first = items
    .filter(i => i.state === 'pending' && i.date >= today)
    .map(i => i.date)
    .sort()[0];
  if (!first) return null;
  if (first === today) return { text: 'Starts today', urgent: true };
  if (first === addDays(today, 1)) return { text: 'Starts tomorrow', urgent: true };
  return { text: dayText(first), urgent: false };
}

/** The site a link goes to, which is what to read before opening it. Null when it is not a web address. */
export function hostOf(link: string): string | null {
  try {
    const url = new URL(link);
    return url.protocol === 'https:' ? url.hostname : null;
  } catch {
    return null;
  }
}

export type Outcome = { tone: 'info' | 'good' | 'bad'; icon: IconName; title: string; text: string };

/** What became of an ad that no longer waits for Livil. Null while it does. */
export function outcomeOf(ad: Pick<AdForReview, 'phase' | 'reviewed_at' | 'items'>): Outcome | null {
  switch (ad.phase) {
    case 'in_review':
      return null;
    case 'with_artist':
      return {
        tone: 'good',
        icon: 'check',
        title: 'Approved',
        text: 'The artist can see it now and will accept or reject it.',
      };
    case 'answered':
      return {
        tone: 'good',
        icon: 'check',
        title: 'Approved',
        text: 'The artist has answered, so this can no longer be changed here.',
      };
    case 'rejected':
      return { tone: 'bad', icon: 'close', title: 'Rejected', text: 'The sponsor was told why.' };
    case 'cancelled':
      return {
        tone: 'info',
        icon: 'close',
        title: 'The sponsor cancelled this request',
        text: ad.reviewed_at ? 'There is nothing to decide.' : 'There is nothing to decide. The artist never saw it.',
      };
    case 'closed':
      return {
        tone: 'info',
        icon: 'clock',
        title: 'This request is closed',
        text: ad.items.some(i => i.state === 'song_removed')
          ? 'The song can no longer take ads.'
          : 'Its dates passed before anyone answered.',
      };
  }
}

/** Reasons to start from. The reviewer can change the words before sending. */
export const COMMON_REASONS = [
  'The link doesn’t open.',
  'This product isn’t allowed on Livil.',
  'The picture is hard to see or read.',
  'The ad is longer than 10 seconds.',
];

/** The database keeps no more than this. */
export const MAX_REASON = 500;

const WORDS: Record<string, string> = {
  not_authorised: 'This account cannot review ads. Sign in with a Livil team account.',
  not_found: 'This request no longer exists.',
  not_for_yourself: 'You cannot review your own ad. Ask someone else on the team.',
  already_reviewed: 'This request changed while you had it open. This is where it stands now.',
  already_answered: 'This request changed while you had it open. This is where it stands now.',
  song_not_open:
    'This song can no longer take ads, so this ad cannot run. The request closes by itself.',
  date_not_open: 'Every date has passed, so this ad cannot run. The request closes by itself.',
  check_preroll_length: 'Play the ad and tick the box before you approve.',
  reason_missing: `Write a reason of up to ${MAX_REASON} characters.`,
};

/** Someone else, or the sponsor, got there first: show the request as it is now. */
export const isOutOfDate = (error: unknown) =>
  ['already_reviewed', 'already_answered'].includes(errorCode(error) ?? '');

/** Words for a review that was refused. Never shows the database's own text. */
export function reviewErrorText(error: unknown): string {
  const code = errorCode(error);
  return code !== null && Object.hasOwn(WORDS, code)
    ? WORDS[code]!
    : 'That did not go through. Check your connection and try again.';
}
