/**
 * The sponsorship functions only a sponsor calls. The ones both sides use are in `../sponsorship`.
 * All of them throw a `SponsorshipError`.
 */
import { supabase } from '../supabase';
import type { DayPoint } from '../data/analytics';
import { fetchCreatorTotals } from '../data/creator';
import { VERIFIED } from '../data/profileBadges';
import type { Day } from '../dash/calendarMonth';
import { callSponsorship as call } from '../sponsorship/rpc';
import type { AdOption, Prices, SongKind, SponsorshipRequest } from '../sponsorship/types';
import { fileExtension, FILE_TYPES } from './files';

export type SponsorAccount = {
  id: string;
  company_name: string;
  logo_path: string | null;
  website: string | null;
  contact_name: string;
  phone: string | null;
  gst_number: string | null;
  created_at: string;
  /** Null when premium is off. It cannot say whether it ever was on. */
  premium_until: string | null;
  /** False until real money works: then only free ads can be requested. */
  paid_bookings: boolean;
  max_days_ahead: number;
};

export type SponsorSong = {
  track_id: string;
  title: string;
  media_kind: SongKind;
  cover_art_url: string | null;
  audio_url: string | null;
  video_url: string | null;
  duration_seconds: number | null;
  artist_id: string;
  artist_username: string;
  artist_name: string;
  /** Since the song was posted. */
  plays: number;
  comments: number;
  prices: Prices;
};

export type SongArtist = {
  username: string;
  name: string;
  photoUrl: string | null;
  bio: string | null;
  joined: string | null;
  verified: boolean;
  /** Null when the server cannot say. */
  verifiedOn: Day | null;
  fans: number;
  /** Null when it could not be read. */
  friends: number | null;
  songs: number;
  plays: number;
};

export type SongReactions = { likes: number; reposts: number };

/** Without the artist's own plays. listeners is different people, so not the sum of the days. */
export type SongPlays = { plays: number; listeners: number; days: DayPoint[] };

export type SongDates = {
  prices: Prices;
  /** The artist can take several sponsors for the same ad and day. */
  may_take_turns: boolean;
  first_date: Day;
  last_date: Day;
  taken: Partial<Record<AdOption, Day[]>>;
};

export type CompanyDetails = {
  company: string;
  contact: string;
  phone: string;
  website: string;
  gst: string;
  logoPath: string | null;
};

export type NewRequest = {
  p_track_id: string;
  p_dates: Partial<Record<AdOption, Day[]>>;
  p_expected_total_paise: number;
  p_link_url: string | null;
  p_picture_path: string | null;
  p_preroll_path: string | null;
  p_preroll_ms: number | null;
  p_message: string | null;
};

const isMissing = (error: unknown) =>
  error instanceof Error && /could not find the function/i.test(error.message);

/** Null when this login is not a sponsor. Also null on a server without sponsorships. */
export async function fetchSponsorMe(): Promise<SponsorAccount | null> {
  try {
    return await call<SponsorAccount | null>('sponsor_me');
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

const companyArgs = (d: CompanyDetails) => ({
  p_company_name: d.company,
  p_contact_name: d.contact,
  p_phone: d.phone || null,
  p_website: d.website || null,
  p_gst_number: d.gst || null,
  p_logo_path: d.logoPath,
});

export const registerSponsor = (d: CompanyDetails) => call<string>('sponsor_register', companyArgs(d));
export const updateSponsor = (d: CompanyDetails) => call<void>('sponsor_update_account', companyArgs(d));

const PAGE = 100;
/** Filters and sorting happen on the page, so it holds every song it lists, up to this many. */
export const MAX_SONGS = 2000;

/** Songs that can be booked, most played first. The server searches song and artist names. */
export async function fetchSongs(search = ''): Promise<SponsorSong[]> {
  const all = new Map<string, SponsorSong>();
  for (let offset = 0; offset < MAX_SONGS; offset += PAGE) {
    const page = await call<SponsorSong[]>('sponsor_songs', {
      p_search: search || null,
      p_limit: PAGE,
      p_offset: offset,
    });
    // A play between two pages can move a song onto both.
    for (const song of page) all.set(song.track_id, song);
    if (page.length < PAGE) break;
  }
  return [...all.values()];
}

/** What the artist's own profile in the app shows. Null when it is hidden or gone. */
export async function fetchSongArtist(id: string): Promise<SongArtist | null> {
  const [profile, totals, badges, friends, verifiedOn] = await Promise.all([
    supabase
      .from('profiles')
      .select('username, display_name, avatar_url, bio, followers_count, created_at')
      .eq('id', id)
      .maybeSingle(),
    fetchCreatorTotals(id),
    supabase.rpc('badges_for_profiles', { p_user_ids: [id] }),
    // `never`: the generated types are older than these functions.
    supabase.rpc('profile_friend_count' as never, { p_user_id: id } as never),
    supabase.rpc('sponsor_artist_verified_on' as never, { p_artist_id: id } as never),
  ]);
  if (profile.error) throw new Error(profile.error.message);
  const p = profile.data;
  if (!p) return null;
  return {
    username: p.username,
    name: p.display_name || p.username,
    photoUrl: p.avatar_url,
    bio: p.bio,
    joined: p.created_at,
    verified: (badges.data ?? []).some(b => b.badge === VERIFIED),
    verifiedOn: verifiedOn.error ? null : (verifiedOn.data as Day | null),
    fans: p.followers_count ?? 0,
    friends: friends.error ? null : Number(friends.data),
    songs: totals.tracks,
    plays: totals.plays,
  };
}

const REACTIONS_PAGE = 1000;

/**
 * Likes and reposts on the upload and on its reposts, as plays and comments are counted.
 * Likes on a repost shared with friends only are missing: a sponsor cannot read that repost.
 */
export async function fetchSongReactions(trackId: string): Promise<SongReactions> {
  const sum = { likes: 0, reposts: 0 };
  for (let from = 0; ; from += REACTIONS_PAGE) {
    const { data, error } = await supabase
      .from('posts')
      .select('likes_count, reposts_count')
      .eq('track_id', trackId)
      .order('id')
      .range(from, from + REACTIONS_PAGE - 1);
    if (error) throw new Error(error.message);
    for (const p of data) {
      sum.likes += p.likes_count ?? 0;
      sum.reposts += p.reposts_count ?? 0;
    }
    if (data.length < REACTIONS_PAGE) return sum;
  }
}

/** The last 30 days. Null on a server that cannot say yet. */
export async function fetchSongPlays(trackId: string): Promise<SongPlays | null> {
  try {
    return await call<SongPlays>('sponsor_song_plays', { p_track_id: trackId });
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

export const fetchSongDates = (trackId: string) =>
  call<SongDates>('sponsor_song_dates', { p_track_id: trackId });

/** Every request, newest first: the counts and results are only right over the whole list. */
export async function fetchSponsorRequests(): Promise<SponsorshipRequest[]> {
  const all: SponsorshipRequest[] = [];
  for (let before: string | null = null; ; ) {
    const page: SponsorshipRequest[] = await call('sponsor_requests', { p_before: before, p_limit: PAGE });
    all.push(...page);
    if (page.length < PAGE) return all;
    before = page[page.length - 1]!.created_at;
  }
}

/** `clientKey` names one press of "Send": the same key again returns the same request. */
export const sendRequest = (clientKey: string, request: NewRequest) =>
  call<string>('sponsor_send_request', { p_client_key: clientKey, ...request });

export const cancelRequest = (id: string) => call<void>('sponsor_cancel_request', { p_request_id: id });

/** A retry must not upload again: files cannot be removed, and only a few unused ones are allowed. */
const uploaded = new WeakMap<File, Promise<string>>();

/** Puts an ad file in the sponsor's own private folder and returns its path. */
export function uploadAdFile(userId: string, file: File): Promise<string> {
  const before = uploaded.get(file);
  if (before) return before;
  const upload = (async () => {
    const extension = fileExtension(file);
    if (!extension) throw new Error('unsupported file');
    const path = `${userId}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage
      .from('sponsor-ads')
      .upload(path, file, { contentType: FILE_TYPES[extension], upsert: false });
    if (error) throw error;
    return path;
  })();
  uploaded.set(file, upload);
  upload.catch(() => uploaded.delete(file));
  return upload;
}
