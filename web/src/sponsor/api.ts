/**
 * The sponsorship functions only a sponsor calls. The ones both sides use are in `../sponsorship`.
 * All of them throw a `SponsorshipError`.
 */
import { supabase } from '../supabase';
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

/** Null when this login is not a sponsor. Also null on a server without sponsorships. */
export async function fetchSponsorMe(): Promise<SponsorAccount | null> {
  try {
    return await call<SponsorAccount | null>('sponsor_me');
  } catch (error) {
    if (error instanceof Error && /could not find the function/i.test(error.message)) return null;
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
/** Searching and sorting happen on the page, so it holds every song, up to this many. */
export const MAX_SONGS = 2000;

/** Songs that can be booked, most played first. */
export async function fetchSongs(): Promise<SponsorSong[]> {
  const all = new Map<string, SponsorSong>();
  for (let offset = 0; offset < MAX_SONGS; offset += PAGE) {
    const page = await call<SponsorSong[]>('sponsor_songs', {
      p_search: null,
      p_limit: PAGE,
      p_offset: offset,
    });
    // A play between two pages can move a song onto both.
    for (const song of page) all.set(song.track_id, song);
    if (page.length < PAGE) break;
  }
  return [...all.values()];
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
