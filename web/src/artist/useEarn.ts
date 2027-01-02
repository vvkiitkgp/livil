import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { indiaToday } from '../sponsorship/days';
import { fetchSponsorshipNotifications, readSponsorshipNotifications } from '../sponsorship/rpc';
import type { SponsorshipNotification, SponsorshipRequest } from '../sponsorship/types';
import type { NotificationsState } from '../data/useNotifications';
import { fetchArtistMe, fetchArtistRequests } from './api';
import { mergeFeeds, toNews } from './feed';
import { statusOf, type ArtistMe } from './rules';

export type EarnState = {
  /** Null until it is known. */
  me: ArtistMe | null;
  requests: readonly SponsorshipRequest[];
  failed: boolean;
  /** Today in India, which is where ad days begin and end. */
  today: string;
  waiting: readonly SponsorshipRequest[];
  /** Resolves when the new answer is on screen, or the old one was kept because it failed. */
  reload: () => Promise<void>;
  /** Reads again only if the last read is getting old. Call it when a page opens. */
  freshen: () => void;
};

/** Opening a page or coming back to the tab reads again, but not more often than this. */
const STALE_MS = 20_000;

/** Who the artist is to sponsors, and every request. Asks nothing while `enabled` is false. */
export function useEarn(userId: string, enabled: boolean): EarnState | null {
  const [data, setData] = useState<{ me: ArtistMe; requests: SponsorshipRequest[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [today, setToday] = useState(indiaToday);
  const latest = useRef(0);
  const readAt = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++latest.current;
    readAt.current = Date.now();
    try {
      const [me, requests] = await Promise.all([fetchArtistMe(), fetchArtistRequests()]);
      if (mine !== latest.current) return;
      setData({ me, requests });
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
    if (!enabled) return;
    setData(null);
    void reload();
    const onVisible = freshen;
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      latest.current += 1;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, freshen, reload, userId]);

  return useMemo(() => {
    if (!enabled) return null;
    const requests = data?.requests ?? [];
    return {
      me: data?.me ?? null,
      requests,
      // A later read that fails keeps what is already on screen.
      failed: failed && data === null,
      today,
      waiting: requests.filter(r => statusOf(r, today) === 'waiting'),
      reload,
      freshen,
    };
  }, [data, enabled, failed, freshen, reload, today]);
}

const PAGE = 30;
const POLL_MS = 60_000;

/**
 * The bell's list with sponsorship news in it. `base` is null while the creator's own
 * notifications are switched off; with sponsorships off too, there is no bell. A sponsor has no
 * `base` and words of their own.
 */
export function useSponsorshipNews(
  userId: string,
  enabled: boolean,
  base: NotificationsState | null,
  /** Words for one of them, or null to leave it out. The same function on every render. */
  toItem: typeof toNews = toNews,
): NotificationsState | null {
  const [rows, setRows] = useState<SponsorshipNotification[] | null>(null);
  const [serverUnread, setServerUnread] = useState(0);
  const [hasOlder, setHasOlder] = useState(false);
  const [failed, setFailed] = useState(false);
  const [seenUpTo, setSeenUpTo] = useState(0);
  const [fresh, setFresh] = useState<ReadonlySet<number>>(new Set());
  const latest = useRef(0);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const refresh = useCallback(() => {
    const mine = ++latest.current;
    fetchSponsorshipNotifications(null, PAGE).then(
      page => {
        if (mine !== latest.current) return;
        const last = page.items[page.items.length - 1]?.id;
        // Keeps what "Show older" added, unless rows may be missing in between.
        const shown = rowsRef.current ?? [];
        const older = last !== undefined && shown.some(n => n.id >= last) ? shown.filter(n => n.id < last) : [];
        setRows([...page.items, ...older]);
        // With older rows kept, whether there are more after them has not changed.
        if (older.length === 0) setHasOlder(page.items.length === PAGE);
        setServerUnread(page.unread);
        setFailed(false);
      },
      () => {
        if (mine === latest.current) setFailed(true);
      },
    );
  }, []);

  useEffect(() => {
    if (!enabled) return;
    setRows(null);
    setSeenUpTo(0);
    refresh();
    const again = () => {
      if (!document.hidden) refresh();
    };
    const timer = setInterval(again, POLL_MS);
    document.addEventListener('visibilitychange', again);
    return () => {
      latest.current += 1;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    };
  }, [enabled, refresh, userId]);

  const isUnseen = useCallback(
    (n: SponsorshipNotification) => n.read_at === null && n.id > seenUpTo,
    [seenUpTo],
  );
  const newest = rows?.[0]?.id ?? 0;
  // The server counts all of them; the list holds one page.
  const unread = newest > seenUpTo ? serverUnread : 0;

  const baseSeen = base?.markSeen;
  const markSeen = useCallback<NotificationsState['markSeen']>(
    (options = {}) => {
      baseSeen?.(options);
      const ids = (rowsRef.current ?? []).filter(isUnseen).map(n => n.id);
      setFresh(prev => new Set(options.keepDots ? [...prev, ...ids] : ids));
      const upTo = rowsRef.current?.[0]?.id;
      if (upTo === undefined || ids.length === 0) return;
      setSeenUpTo(upTo);
      // If this fails they stay new, and the next visit marks them.
      readSponsorshipNotifications(upTo).catch(() => {});
    },
    [baseSeen, isUnseen],
  );

  const baseRefresh = base?.refresh;
  const refreshBoth = useCallback(() => {
    baseRefresh?.();
    refresh();
  }, [baseRefresh, refresh]);

  const baseOlder = base?.loadOlder;
  const loadOlder = useCallback(async () => {
    const last = rowsRef.current?.[rowsRef.current.length - 1]?.id;
    await Promise.all([
      baseOlder?.(),
      hasOlder && last !== undefined
        ? fetchSponsorshipNotifications(last, PAGE).then(page => {
            setRows(shown => [...(shown ?? []), ...page.items.filter(n => !shown?.some(x => x.id === n.id))]);
            setHasOlder(page.items.length === PAGE);
          })
        : undefined,
    ]);
  }, [baseOlder, hasOlder]);

  const items = useMemo(
    () =>
      mergeFeeds(
        { items: (rows ?? []).flatMap(n => toItem(n, isUnseen(n) || fresh.has(n.id)) ?? []), hasOlder },
        { items: base?.items ?? [], hasOlder: Boolean(base?.loadOlder) },
      ),
    [rows, isUnseen, fresh, hasOlder, toItem, base?.items, base?.loadOlder],
  );

  if (!enabled) return base;
  const statuses = [rows ? 'ready' : failed ? 'error' : 'loading', base?.status ?? 'ready'] as const;
  return {
    // One that fails must not hide behind the other: a missing request is a missed answer.
    status: statuses.includes('error') ? 'error' : statuses.includes('loading') ? 'loading' : 'ready',
    items,
    unread: unread + (base?.unread ?? 0),
    markSeen,
    refresh: refreshBoth,
    loadOlder: hasOlder || baseOlder ? loadOlder : null,
  };
}
