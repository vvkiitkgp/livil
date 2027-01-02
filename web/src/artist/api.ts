/**
 * The sponsorship functions only an artist calls. The ones both sides use are in `../sponsorship`.
 * All of them throw a `SponsorshipError`.
 */
import type { AdOption, Prices, SongKind, SponsorshipRequest } from '../sponsorship/types';
import { callSponsorship as call } from '../sponsorship/rpc';
import type { ArtistMe } from './rules';

export type ArtistSong = {
  track_id: string;
  title: string;
  media_kind: SongKind;
  cover_art_url: string | null;
  /** An option that is missing has no price. 0 is free. */
  prices: Prices;
  can_earn: boolean;
  /** Why Livil stopped it from earning. */
  stopped_reason: string | null;
};

export const fetchArtistMe = () => call<ArtistMe>('sponsorship_artist_me');
export const fetchArtistSongs = () => call<ArtistSong[]>('sponsorship_artist_songs');

/** Null takes the price away. The server refuses 0 unless `confirmFree` says it was meant. */
export const setPrice = (trackId: string, option: AdOption, paise: number | null, confirmFree = false) =>
  call<void>('sponsorship_artist_set_price', {
    p_track_id: trackId,
    p_option: option,
    p_price_paise: paise,
    p_confirm_free: confirmFree,
  });

const PAGE = 100;

/**
 * Every request, newest first. All of them, because the count of waiting ones, the calendar and
 * "who else wants this day" are only right over the whole list.
 */
export async function fetchArtistRequests(): Promise<SponsorshipRequest[]> {
  const all: SponsorshipRequest[] = [];
  for (let before: string | null = null; ; ) {
    const page: SponsorshipRequest[] = await call('sponsorship_artist_requests', {
      p_before: before,
      p_limit: PAGE,
    });
    all.push(...page);
    if (page.length < PAGE) return all;
    before = page[page.length - 1]!.created_at;
  }
}

/** The one answer. Every item not in `accept` is declined for good; none at all rejects it. */
export const answerRequest = (requestId: string, accept: readonly string[]) =>
  call<void>('sponsorship_artist_answer', { p_request_id: requestId, p_accept: accept });
