/** What every sponsor page reads: the account, its requests, and where songs come from. */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { NotificationsState } from '../data/useNotifications';
import { indiaToday } from '../sponsorship/days';
import { fetchWallet, fetchWholeWallet } from '../sponsorship/rpc';
import type { SponsorshipRequest, Wallet } from '../sponsorship/types';
import {
  fetchSongArtist,
  fetchSongPlays,
  fetchSongReactions,
  fetchSongDates,
  fetchSongs,
  fetchSponsorMe,
  fetchSponsorRequests,
  type SongArtist,
  type SongPlays,
  type SongReactions,
  type SongDates,
  type SponsorAccount,
  type SponsorSong,
} from './api';
import { demoArtist, DEMO_SONGS, DEMO_WALLET, demoDates, demoPlays, demoRequests } from './demo';
import { hasPremium, searchSongs, stageOf, type Stage } from './rules';

/** Where the pages read songs and money: the server, or the guide's made-up ones. */
export type Source = {
  demo: boolean;
  /** Every song, or the ones whose song or artist name matches. */
  songs: (search?: string) => Promise<SponsorSong[]>;
  /** Undefined when it cannot be booked. */
  song: (trackId: string) => Promise<SponsorSong | undefined>;
  artist: (artistId: string) => Promise<SongArtist | null>;
  reactions: (trackId: string) => Promise<SongReactions>;
  /** Null when the server cannot say yet. */
  plays: (trackId: string) => Promise<SongPlays | null>;
  dates: (trackId: string) => Promise<SongDates>;
  /** The whole history. */
  wallet: () => Promise<Wallet>;
  /** Only the totals are right; the history is cut short. */
  balance: () => Promise<Wallet>;
};

export type SponsorData = {
  userId: string;
  email: string;
  account: SponsorAccount;
  /** Null until they are known. */
  requests: readonly SponsorshipRequest[] | null;
  failed: boolean;
  premium: boolean;
  stage: Stage;
  /** Today in India, where ad days begin and end. */
  today: string;
  source: Source;
  news: NotificationsState | null;
  reload: () => Promise<void>;
  startGuide: () => void;
};

const Context = createContext<SponsorData | null>(null);
export const SponsorProvider = Context.Provider;

export function useSponsor(): SponsorData {
  const data = useContext(Context);
  if (!data) throw new Error('useSponsor outside the sponsor pages');
  return data;
}

/** Coming back to the tab or opening a page reads again, but not more often than this. */
const STALE_MS = 20_000;
const SONGS_MS = 5 * 60_000;

/**
 * The song list is long and changes slowly, so going from one song to another reuses it. A
 * search always asks the server, and can find a song that is not in the reused list.
 */
export function liveSource(): Source {
  const found = new Map<string, SponsorSong>();
  let songs: { at: number; list: Promise<SponsorSong[]> } | null = null;
  const everySong = () => {
    if (!songs || Date.now() - songs.at > SONGS_MS) {
      const next = { at: Date.now(), list: fetchSongs() };
      songs = next;
      next.list.catch(() => {
        if (songs === next) songs = null;
      });
    }
    return songs.list;
  };
  return {
    demo: false,
    songs: async search => {
      if (search) {
        const list = await fetchSongs(search);
        for (const s of list) found.set(s.track_id, s);
        return list;
      }
      return everySong();
    },
    song: async id => (await everySong()).find(s => s.track_id === id) ?? found.get(id),
    artist: fetchSongArtist,
    reactions: fetchSongReactions,
    plays: fetchSongPlays,
    dates: fetchSongDates,
    wallet: fetchWholeWallet,
    balance: () => fetchWallet(null, 1),
  };
}

const DEMO_SOURCE: Source = {
  demo: true,
  songs: async (search = '') => searchSongs(DEMO_SONGS, search),
  song: async id => DEMO_SONGS.find(s => s.track_id === id),
  artist: async id => demoArtist(id),
  reactions: async () => ({ likes: 640, reposts: 58 }),
  plays: async () => demoPlays(),
  dates: async id => demoDates(id),
  wallet: async () => DEMO_WALLET,
  balance: async () => DEMO_WALLET,
};

/** The live account and requests, or the guide's examples while it runs. */
export function useSponsorData(
  first: SponsorAccount,
  guide: boolean,
): Pick<SponsorData, 'account' | 'requests' | 'failed' | 'premium' | 'stage' | 'today' | 'source' | 'reload'> & {
  freshen: () => void;
} {
  const [account, setAccount] = useState(first);
  const [requests, setRequests] = useState<SponsorshipRequest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [today, setToday] = useState(() => indiaToday());
  const [live] = useState(liveSource);
  const latest = useRef(0);
  const readAt = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++latest.current;
    readAt.current = Date.now();
    try {
      const [me, list] = await Promise.all([fetchSponsorMe(), fetchSponsorRequests()]);
      if (mine !== latest.current) return;
      if (me) setAccount(me);
      setRequests(list);
      setFailed(false);
    } catch {
      if (mine === latest.current) setFailed(true);
    }
    if (mine === latest.current) setToday(indiaToday());
  }, []);

  const freshen = useCallback(() => {
    if (!document.hidden && Date.now() - readAt.current > STALE_MS) void reload();
  }, [reload]);

  useEffect(() => {
    void reload();
    document.addEventListener('visibilitychange', freshen);
    return () => {
      latest.current += 1;
      document.removeEventListener('visibilitychange', freshen);
    };
  }, [freshen, reload]);

  return useMemo(() => {
    const premium = hasPremium(account);
    const base = { account, premium, today, reload, freshen };
    return guide
      ? {
          ...base,
          requests: demoRequests(account.company_name, today),
          failed: false,
          stage: 'active' as const,
          source: DEMO_SOURCE,
        }
      : {
          ...base,
          requests,
          // A later read that fails keeps what is already on screen.
          failed: failed && requests === null,
          stage: stageOf(premium, (requests?.length ?? 0) > 0),
          source: live,
        };
  }, [account, failed, freshen, guide, live, reload, requests, today]);
}
