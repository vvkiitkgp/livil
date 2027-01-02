/**
 * Made-up songs and requests for the guide, which a new sponsor sees before premium opens the
 * real ones. The pages say so while it runs.
 */
import { addDays, indiaToday } from '../sponsorship/days';
import type { AdOption, ItemState, Prices, SongKind, SponsorshipRequest, Wallet } from '../sponsorship/types';
import type { SongArtist, SongDates, SongPlays, SponsorSong } from './api';

const song = (
  id: string,
  title: string,
  artist: string,
  kind: SongKind,
  duration: number,
  plays: number,
  comments: number,
  prices: Prices,
): SponsorSong => ({
  track_id: id,
  title,
  media_kind: kind,
  cover_art_url: null,
  audio_url: null,
  video_url: null,
  duration_seconds: duration,
  artist_id: id,
  artist_username: id,
  artist_name: artist,
  plays,
  comments,
  prices,
});

export const DEMO_ID = 'example';
export const DEMO_SONGS: SponsorSong[] = [
  song(DEMO_ID, 'Example song one', 'Example artist', 'audio', 222, 48200, 320, { cover: 30000, notification: 20000, preroll: 40000 }),
  song('example-2', 'Example song two', 'Another artist', 'video', 205, 31900, 184, { pill: 25000, notification: 15000 }),
  song('example-3', 'Example song three', 'Third artist', 'audio', 187, 12400, 96, { cover: 0, notification: 0 }),
  song('example-4', 'Example song four', 'Fourth artist', 'video', 241, 8600, 41, { pill: 10000, preroll: 20000 }),
];

export const demoArtist = (id: string): SongArtist => {
  const mine = DEMO_SONGS.find(s => s.artist_id === id);
  return {
    username: 'example',
    name: mine?.artist_name ?? 'Example artist',
    photoUrl: null,
    bio: 'An example of what an artist writes about themselves.',
    joined: '2026-09-01T00:00:00Z',
    verified: true,
    verifiedOn: '2026-12-12',
    fans: 1240,
    friends: 86,
    songs: 9,
    plays: (mine?.plays ?? 0) * 2,
  };
};

export const demoPlays = (today = indiaToday()): SongPlays => {
  const days = Array.from({ length: 30 }, (_, i) => {
    const plays = 20 + i + ((i * 7) % 11);
    return { day: addDays(today, i - 29), plays, listeners: Math.round(plays * 0.7) };
  });
  return { plays: days.reduce((n, d) => n + d.plays, 0), listeners: 412, days };
};

export const DEMO_RANGE = (today = indiaToday()) => ({ start: addDays(today, 5), end: addDays(today, 7) });

export const demoDates = (trackId: string, today = indiaToday()): SongDates => ({
  prices: DEMO_SONGS.find(s => s.track_id === trackId)?.prices ?? {},
  may_take_turns: false,
  first_date: addDays(today, 1),
  last_date: addDays(today, 90),
  taken: { cover: [addDays(today, 10)] },
});

export const DEMO_WALLET: Wallet = {
  balance_paise: 1000000,
  on_hold_paise: 0,
  entries: [
    {
      id: 1,
      amount_paise: 1000000,
      reason: 'top_up',
      created_at: new Date().toISOString(),
      ad_date: null,
      option: null,
      request_id: null,
      song_title: null,
      company_name: null,
    },
  ],
};

export function demoRequests(company: string, today = indiaToday()): SponsorshipRequest[] {
  const s = DEMO_SONGS[0]!;
  const item = (option: AdOption, ahead: number, state: ItemState) => ({
    id: `${option}${ahead}`,
    option,
    date: addDays(today, ahead),
    price_paise: s.prices[option]!,
    state,
    needs_review: false,
    taken: false,
  });
  return [
    {
      id: DEMO_ID,
      phase: 'with_artist',
      created_at: `${addDays(today, -2)}T06:00:00Z`,
      reviewed_at: `${addDays(today, -1)}T06:00:00Z`,
      answered_at: null,
      reject_reason: null,
      track_id: s.track_id,
      song_title: s.title,
      song_cover_url: null,
      song_kind: s.media_kind,
      artist_id: s.artist_id,
      artist_name: s.artist_name,
      company_name: company,
      company_logo: null,
      company_site: null,
      link_url: 'https://example.com/offer',
      picture_path: null,
      preroll_path: null,
      preroll_ms: null,
      message: 'Get 20% off your next order.',
      items: [5, 6, 7].flatMap(d => [item('cover', d, 'pending'), item('notification', d, 'pending')]),
    },
  ];
}
