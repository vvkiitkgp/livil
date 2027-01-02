/**
 * What the sponsorship functions return. Written by hand from the `20270103*` migrations: the
 * generated types are older than these functions. Money is always whole paise.
 */
import type { Day } from '../dash/calendarMonth';

export type AdOption = 'cover' | 'pill' | 'preroll' | 'notification';
export type SongKind = 'audio' | 'video';
/** A missing option is not for sale; 0 is free. */
export type Prices = Partial<Record<AdOption, number>>;

export type ItemState =
  | 'pending'
  | 'accepted'
  | 'completed'
  | 'declined'
  | 'cancelled'
  | 'expired'
  | 'ad_rejected'
  | 'song_removed'
  | 'stopped';

/** One ad option on one date. */
export type RequestItem = {
  id: string;
  option: AdOption;
  date: Day;
  price_paise: number;
  state: ItemState;
  /** Livil has to decide whether this date counts. */
  needs_review: boolean;
  /** Another ad already has this place. Only ever true for an artist without Premium. */
  taken: boolean;
};

export type RequestPhase =
  | 'in_review'
  | 'with_artist'
  | 'answered'
  | 'rejected'
  | 'cancelled'
  | 'closed';

export type SponsorshipRequest = {
  id: string;
  phase: RequestPhase;
  created_at: string;
  answered_at: string | null;
  /** Null once the song is deleted; the title and cover stay. */
  track_id: string | null;
  song_title: string;
  song_cover_url: string | null;
  song_kind: SongKind;
  artist_id: string | null;
  artist_name: string;
  company_name: string;
  company_logo: string | null;
  company_site: string | null;
  link_url: string | null;
  /** Paths in the private `sponsor-ads` bucket: see `adFileUrl`. */
  picture_path: string | null;
  preroll_path: string | null;
  preroll_ms: number | null;
  message: string | null;
  items: RequestItem[];
  /** Only the sponsor and Livil are sent these two. */
  reject_reason?: string | null;
  reviewed_at?: string | null;
};

export type WalletReason = 'top_up' | 'hold' | 'release' | 'credit';

export type WalletEntry = {
  id: number;
  /** Negative when it leaves the balance. */
  amount_paise: number;
  reason: WalletReason;
  created_at: string;
  ad_date: Day | null;
  option: AdOption | null;
  request_id: string | null;
  song_title: string | null;
  company_name: string | null;
};

export type Wallet = { balance_paise: number; on_hold_paise: number; entries: WalletEntry[] };

export type SponsorshipNotification = {
  id: string;
  kind: string;
  request_id: string | null;
  data: {
    song?: string;
    company?: string;
    reason?: string;
    accepted?: number;
    /** A count, or the dates themselves for `date_completed`. */
    dates?: number | Day[];
  };
  created_at: string;
  read_at: string | null;
};
