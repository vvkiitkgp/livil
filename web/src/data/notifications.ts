/**
 * The creator's notifications: likes, comments and reposts on their own uploads, and new fans.
 *
 * The same rows the phone's Activity screen reads (`src/services/activity.ts`), listed by the
 * same function, `activity_list_v2`, which returns only the caller's rows and leaves out blocked
 * people. The other types (friend requests, mentions, credits, …) belong to the phone. They are
 * neither shown nor marked read here, so they are still new when the phone is opened.
 */
import { supabase } from '../supabase';
import { formatAgo } from '../format';
import type { NotificationItem } from '../dash/NotificationBell';

type Row = {
  id: string;
  type: string;
  actor_id: string | null;
  post_id: string | null;
  agg_count: number | null;
  is_read: boolean;
  updated_at: string;
  payload: { comment_text?: string } | null;
  actor_username: string | null;
  actor_display_name: string | null;
  post_title: string | null;
};

export type CreatorNotification = Omit<NotificationItem, 'when'> & {
  /** A new like on the same song reuses the row, so "which one was seen" needs this too. */
  updatedAt: string;
};

/** Asks for the most the server gives, because rows of other types are dropped after. */
const PAGE = 100;

/** One row in words, or null when the studio does not show it. `uploads` are the caller's own. */
export function toNotification(row: Row, uploads: ReadonlySet<string>): CreatorNotification | null {
  const base = { id: row.id, updatedAt: row.updated_at, unread: !row.is_read };
  // A deleted account leaves its row behind without a person.
  const who =
    row.actor_display_name?.trim() || (row.actor_username ? `@${row.actor_username}` : 'Someone');

  if (row.type === 'new_fan') {
    return {
      ...base,
      icon: 'user',
      tone: 'good',
      title: `${who} is a new fan`,
      href: row.actor_username ? `/@${encodeURIComponent(row.actor_username)}` : undefined,
    };
  }

  if (!row.post_id || !uploads.has(row.post_id)) return null;
  const song = row.post_title ? `“${row.post_title}”` : 'your song';
  const to = `/tracks/${row.post_id}`;
  switch (row.type) {
    case 'like': {
      const others = (row.agg_count ?? 1) - 1;
      const people = others > 0 ? `${who} and ${others} other${others === 1 ? '' : 's'}` : who;
      return { ...base, icon: 'heart', title: `${people} liked ${song}`, to };
    }
    case 'comment':
      return {
        ...base,
        icon: 'comment',
        tone: 'info',
        title: `${who} commented on ${song}`,
        text: row.payload?.comment_text?.trim() || undefined,
        to,
      };
    case 'repost':
      return { ...base, icon: 'repost', tone: 'good', title: `${who} reposted ${song}`, to };
    default:
      return null;
  }
}

export type NotificationPage = {
  items: CreatorNotification[];
  /** Pass to the next call for older ones; null at the end. */
  next: string | null;
};

/** Newest first. Throws on failure: "nothing yet" during an outage is a lie. */
export async function fetchNotifications(
  userId: string,
  before: string | null = null,
): Promise<NotificationPage> {
  // `never`: the generated types are older than this function (20261031000000).
  const { data, error } = await supabase.rpc(
    'activity_list_v2' as never,
    { p_limit: PAGE, p_before: before } as never,
  );
  if (error) throw new Error((error as { message: string }).message);
  const rows = (data ?? []) as unknown as Row[];

  // Activity also covers the caller's reposts of other people's songs, which have no page here.
  const ids = [
    ...new Set(
      rows
        .filter(r => r.type === 'like' || r.type === 'comment' || r.type === 'repost')
        .flatMap(r => r.post_id ?? []),
    ),
  ];
  let uploads = new Set<string>();
  if (ids.length > 0) {
    const posts = await supabase
      .from('posts')
      .select('id')
      .in('id', ids)
      .eq('author_id', userId)
      .eq('kind', 'upload');
    if (posts.error) throw new Error(posts.error.message);
    uploads = new Set(posts.data.map(p => p.id));
  }

  return {
    items: rows.flatMap(r => toNotification(r, uploads) ?? []),
    next: rows.length === PAGE ? rows[rows.length - 1]!.updated_at : null,
  };
}

/**
 * A fresh first page over the list already on screen, keeping what "Show older" added.
 *
 * What is older than the page stays; what should be in the page and is not (a like taken back)
 * goes. With nothing in common, rows may be missing in between, so the page starts over.
 */
export function mergeLatest(shown: NotificationPage | null, page: NotificationPage): NotificationPage {
  const ids = new Set(page.items.map(n => n.id));
  const end = page.next;
  if (!shown || end === null || !shown.items.some(n => ids.has(n.id))) return page;
  return {
    items: [...page.items, ...shown.items.filter(n => n.updatedAt < end && !ids.has(n.id))],
    next: shown.next !== null && shown.next > end ? end : shown.next,
  };
}

/** The next page under the list. */
export function appendOlder(shown: NotificationPage, page: NotificationPage): NotificationPage {
  const ids = new Set(shown.items.map(n => n.id));
  return {
    // A like on an old song moves its row to the top, so it can be in both.
    items: [...shown.items, ...page.items.filter(n => !ids.has(n.id))],
    next: page.next,
  };
}

/**
 * Mark these read, and only these. The phone marks everything, because it shows everything.
 *
 * `is_read` is the phone's own column, so its badge drops too. The `updated_at` limit keeps a
 * like that arrived after the list was read from being marked before anyone saw it.
 */
export async function markNotificationsRead(
  seen: readonly Pick<CreatorNotification, 'id' | 'updatedAt'>[],
): Promise<void> {
  if (seen.length === 0) return;
  const newest = seen.reduce((max, n) => (n.updatedAt > max ? n.updatedAt : max), '');
  const { error } = await supabase
    .from('activity_notifications')
    .update({ is_read: true })
    .in('id', seen.map(n => n.id))
    .eq('is_read', false)
    .lte('updated_at', newest);
  if (error) throw new Error(error.message);
}

/** `updatedAt` stays on it, so sponsorship news can be sorted in between (`artist/feed.ts`). */
export type TimedItem = NotificationItem & { updatedAt: string };

/** For the list: with its age in words, and the dot on the ones new to this visit. */
export function toItem(n: CreatorNotification, isNew: boolean): TimedItem {
  return { ...n, when: formatAgo(n.updatedAt), unread: isNew };
}
