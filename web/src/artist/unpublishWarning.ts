import { rupees } from '../sponsorship/money';
import { plural } from '../format';
import { itemsIn, statusOf, total } from './rules';
import type { EarnState } from './useEarn';

/** What unpublishing does to the sponsors on a song. Empty when there are none. */
export function unpublishWarning(
  earn: Pick<EarnState, 'requests' | 'today'> | null,
  trackId: string,
): string {
  if (!earn) return '';
  const mine = earn.requests.filter(r => r.track_id === trackId);
  // `settling` is a day that has passed, which is still the artist's money.
  const booked = mine.flatMap(r => itemsIn(r, earn.today, 'booked', 'today'));
  const waiting = mine.filter(r => statusOf(r, earn.today) === 'waiting').length;
  const parts: string[] = [];
  if (booked.length > 0) {
    const money = total(booked);
    parts.push(
      `${plural(booked.length, 'booked ad')} will not run${money > 0 ? `, and ${rupees(money)} goes back to sponsors` : ''}.`,
    );
  }
  if (waiting > 0) {
    parts.push(`${plural(waiting, 'request')} waiting for your answer will close.`);
  }
  return parts.length > 0 ? ` ${parts.join(' ')}` : '';
}
