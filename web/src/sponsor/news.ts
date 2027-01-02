/** Sponsorship news for a sponsor, in words. */
import type { TimedItem } from '../data/notifications';
import { formatAgo, plural } from '../format';
import type { SponsorshipNotification } from '../sponsorship/types';

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Null for a kind meant for an artist, or one this page does not know. */
export function toSponsorNews(n: SponsorshipNotification, isNew: boolean): TimedItem | null {
  const title = text(n.data.song);
  const song = title ? `“${title}”` : 'a song';
  const reason = text(n.data.reason);
  const count = typeof n.data.dates === 'number' ? n.data.dates : 0;
  const dates = count > 0 ? plural(count, 'date') : 'Some dates';
  const money = 'If they cost money, it is back in your wallet.';
  const base = {
    id: `sponsorship-${n.id}`,
    updatedAt: n.created_at,
    when: formatAgo(n.created_at),
    unread: isNew,
    to: n.request_id ? `/sponsor/requests/${n.request_id}` : '/sponsor/requests',
  };
  switch (n.kind) {
    case 'livil_rejected':
      return { ...base, icon: 'close', tone: 'bad', title: `Livil rejected your ad for ${song}`, text: reason ? `Reason: ${reason}` : undefined };
    case 'artist_answered':
      return {
        ...base,
        icon: 'check',
        tone: 'good',
        title: 'The artist accepted your request',
        text: typeof n.data.accepted === 'number' ? `${song}, ${plural(n.data.accepted, 'ad date')}.` : song,
      };
    case 'artist_declined':
      return { ...base, icon: 'close', tone: 'bad', title: 'The artist rejected your request', text: `It was for ${song}.` };
    case 'dates_expired':
      return { ...base, icon: 'clock', title: `${dates} passed without an answer`, text: `They were for ${song}. ${money}` };
    case 'song_removed':
      return { ...base, icon: 'warning', title: `${song} can no longer take ads`, text: `${dates} will not run. ${money}` };
    case 'ad_stopped':
      return { ...base, icon: 'warning', tone: 'bad', title: `Livil stopped your ad on ${song}`, text: reason ? `Reason: ${reason}` : undefined };
    default:
      return null;
  }
}
