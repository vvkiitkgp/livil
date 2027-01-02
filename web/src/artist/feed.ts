/** Sponsorship news in words, and one list out of it and the creator's own notifications. */
import type { SponsorshipNotification } from '../sponsorship/types';
import { daysText } from '../sponsorship/days';
import type { TimedItem } from '../data/notifications';
import { formatAgo } from '../format';

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Null for a kind this page does not know, such as one meant for sponsors. */
export function toNews(n: SponsorshipNotification, isNew: boolean): TimedItem | null {
  const who = text(n.data.company) ?? 'A sponsor';
  const title = text(n.data.song);
  const song = title ? `“${title}”` : 'your song';
  const reason = text(n.data.reason);
  const base = {
    id: `sponsorship-${n.id}`,
    updatedAt: n.created_at,
    when: formatAgo(n.created_at),
    unread: isNew,
    to: n.request_id ? `/earn/requests/${n.request_id}` : '/earn/requests',
  };
  switch (n.kind) {
    case 'new_request':
      return { ...base, icon: 'send', tone: 'info', title: `New request from ${who}`, text: `They want to advertise on ${song}.` };
    case 'request_cancelled':
      return { ...base, icon: 'close', title: `${who}’s request is cancelled`, text: `It was for ${song}. You do not need to do anything.` };
    case 'date_about_to_pass':
      return { ...base, icon: 'clock', title: `Answer ${who} soon`, text: `The first date they want on ${song} is about to pass.` };
    case 'date_completed': {
      const days = Array.isArray(n.data.dates) ? n.data.dates.filter((d): d is string => typeof d === 'string') : [];
      return { ...base, icon: 'check', tone: 'good', title: `${who}’s ad ran on ${song}`, text: days.length > 0 ? daysText(days) : undefined };
    }
    case 'song_cannot_earn':
      return { ...base, icon: 'warning', tone: 'bad', title: `${song} can no longer earn`, text: reason ? `Reason: ${reason}` : undefined, to: '/earn/songs' };
    case 'ad_stopped':
      return { ...base, icon: 'warning', tone: 'bad', title: `Livil stopped ${who}’s ad on ${song}`, text: reason ? `Reason: ${reason}` : undefined };
    default:
      return null;
  }
}

export type Feed = { items: readonly TimedItem[]; hasOlder: boolean };

/**
 * Newest first. While one list has older rows still on the server, nothing older than its last
 * loaded row is shown from the other: rows would otherwise slip in between later.
 */
export function mergeFeeds(a: Feed, b: Feed): TimedItem[] {
  const at = (i: TimedItem) => Date.parse(i.updatedAt);
  const floor = (f: Feed) => (f.hasOlder && f.items.length > 0 ? Math.min(...f.items.map(at)) : -Infinity);
  const from = Math.max(floor(a), floor(b));
  return [...a.items, ...b.items].filter(i => at(i) >= from).sort((x, y) => at(y) - at(x));
}
