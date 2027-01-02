import type { IconName } from '../dash/Icon';
import type { Tone } from '../dash/parts';
import type { ItemState, SponsorshipRequest } from './types';

export type Status = { tone: Tone; icon: IconName; text: string };

export type RequestStatus =
  | 'review'
  | 'artist'
  | 'all_set'
  | 'partly'
  | 'rejected_livil'
  | 'rejected_artist'
  | 'stopped'
  | 'cancelled'
  | 'expired'
  | 'song_removed';

export const REQUEST_STATUS: Record<RequestStatus, Status> = {
  review: { tone: 'wait', icon: 'clock', text: 'Livil review' },
  artist: { tone: 'wait', icon: 'clock', text: 'Waiting for artist' },
  all_set: { tone: 'good', icon: 'check', text: 'All set' },
  partly: { tone: 'good', icon: 'check', text: 'Partly accepted' },
  rejected_livil: { tone: 'bad', icon: 'close', text: 'Rejected by Livil' },
  rejected_artist: { tone: 'bad', icon: 'close', text: 'Rejected by artist' },
  stopped: { tone: 'bad', icon: 'close', text: 'Stopped by Livil' },
  cancelled: { tone: 'neutral', icon: 'close', text: 'Cancelled' },
  expired: { tone: 'neutral', icon: 'clock', text: 'Dates passed' },
  song_removed: { tone: 'neutral', icon: 'close', text: 'Song removed' },
};

/** One date of a request, once it has been sent. */
export const ITEM_STATUS: Record<ItemState, Status> = {
  pending: { tone: 'wait', icon: 'clock', text: 'Waiting' },
  accepted: { tone: 'good', icon: 'check', text: 'Accepted' },
  completed: { tone: 'good', icon: 'check', text: 'Completed' },
  declined: { tone: 'bad', icon: 'close', text: 'Rejected' },
  cancelled: { tone: 'neutral', icon: 'close', text: 'Cancelled' },
  expired: { tone: 'neutral', icon: 'clock', text: 'Date passed' },
  ad_rejected: { tone: 'bad', icon: 'close', text: 'Rejected by Livil' },
  song_removed: { tone: 'neutral', icon: 'close', text: 'Song removed' },
  stopped: { tone: 'bad', icon: 'close', text: 'Stopped by Livil' },
};

/** The artist said yes to this date, whatever happened to it afterwards. */
const wasAccepted = (state: ItemState) =>
  state === 'accepted' || state === 'completed' || state === 'stopped';

/**
 * Where a whole request stands. The phase alone is not enough: `answered` covers both yes and
 * no, and `closed` both dates that passed and a song that went away.
 */
export function requestStatus({ phase, items }: Pick<SponsorshipRequest, 'phase' | 'items'>): RequestStatus {
  if (phase === 'in_review') return 'review';
  if (phase === 'with_artist') return 'artist';
  if (phase === 'rejected') return 'rejected_livil';
  if (phase === 'cancelled') return 'cancelled';
  const has = (state: ItemState) => items.some(i => i.state === state);
  if (has('accepted') || has('completed')) {
    return items.every(i => wasAccepted(i.state)) ? 'all_set' : 'partly';
  }
  if (has('stopped')) return 'stopped';
  if (has('song_removed')) return 'song_removed';
  return phase === 'answered' && has('declined') ? 'rejected_artist' : 'expired';
}
