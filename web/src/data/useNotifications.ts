import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NotificationItem } from '../dash/NotificationBell';
import { supabase } from '../supabase';
import {
  appendOlder,
  fetchNotifications,
  markNotificationsRead,
  mergeLatest,
  toItem,
  type CreatorNotification,
  type NotificationPage,
} from './notifications';

export type NotificationsState = {
  status: 'loading' | 'error' | 'ready';
  items: NotificationItem[];
  unread: number;
  /**
   * They are on screen: clear the count, here and on the phone. Their dots stay until the bell
   * is opened again; `keepDots` adds to the dots already showing instead.
   */
  markSeen: (options?: { keepDots?: boolean }) => void;
  refresh: () => void;
  /** Null when there is nothing older. */
  loadOlder: (() => Promise<void>) | null;
};

const keyOf = (n: CreatorNotification) => `${n.id}@${n.updatedAt}`;
const NONE: ReadonlySet<string> = new Set();
const EMPTY: readonly CreatorNotification[] = [];

/** Removing a channel takes a moment, and asking for the same name meanwhile returns the old one. */
let channels = 0;

/** One live list for the bell and the full page. Asks nothing while `enabled` is false. */
export function useNotifications(userId: string, enabled: boolean): NotificationsState {
  const [list, setList] = useState<NotificationPage | null>(null);
  const [failed, setFailed] = useState(false);
  // Seen on this page already, whatever the server says: a list read just before the mark
  // landed must not bring the count back, and a mark that fails must not be retried in a loop.
  const [seen, setSeen] = useState(NONE);
  const [fresh, setFresh] = useState(NONE);
  const latest = useRef(0);

  const refresh = useCallback(() => {
    const mine = ++latest.current;
    fetchNotifications(userId).then(
      page => {
        if (mine !== latest.current) return;
        setList(shown => mergeLatest(shown, page));
        setFailed(false);
      },
      () => {
        if (mine === latest.current) setFailed(true);
      },
    );
  }, [userId]);

  useEffect(() => {
    if (!enabled) return;
    refresh();
    // Marking ten read sends ten events; one reload covers them.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 400);
    };
    const channel = supabase
      .channel(`studio-activity:${userId}:${++channels}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'activity_notifications',
          filter: `recipient_id=eq.${userId}`,
        },
        soon,
      )
      .subscribe();
    // A sleeping laptop drops the connection, and whatever arrived meanwhile with it.
    const onVisible = () => {
      if (!document.hidden) soon();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      latest.current += 1;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      void supabase.removeChannel(channel);
    };
  }, [enabled, refresh, userId]);

  const all = list?.items ?? EMPTY;
  const unseen = useMemo(() => all.filter(n => n.unread && !seen.has(keyOf(n))), [all, seen]);

  const unseenRef = useRef(unseen);
  unseenRef.current = unseen;
  const markSeen = useCallback(({ keepDots = false } = {}) => {
    const now = unseenRef.current;
    const keys = now.map(keyOf);
    setFresh(prev => new Set(keepDots ? [...prev, ...keys] : keys));
    if (now.length === 0) return;
    setSeen(prev => new Set([...prev, ...keys]));
    // Nothing to tell anyone if this fails: they stay new, and the next visit marks them.
    markNotificationsRead(now).catch(() => {});
  }, []);

  const next = list?.next ?? null;
  const loadOlder = useCallback(async () => {
    const page = await fetchNotifications(userId, next);
    // The list may have started over meanwhile; these would then follow a gap.
    setList(shown => (shown?.next === next ? appendOlder(shown, page) : shown));
  }, [userId, next]);

  const items = useMemo(
    () => all.map(n => toItem(n, fresh.has(keyOf(n)) || (n.unread && !seen.has(keyOf(n))))),
    [all, fresh, seen],
  );

  return {
    // A refresh that fails keeps the list already on screen.
    status: list ? 'ready' : failed ? 'error' : 'loading',
    items,
    unread: unseen.length,
    markSeen,
    refresh,
    loadOlder: next === null ? null : loadOlder,
  };
}
