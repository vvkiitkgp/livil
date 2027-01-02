import {
  appendOlder,
  fetchNotifications,
  markNotificationsRead,
  mergeLatest,
  toNotification,
  type CreatorNotification,
} from '../notifications';

type Answer = { data: unknown; error: { message: string } | null };
let mockAnswers: Record<string, Answer>;
let mockCalls: [string, ...unknown[]][];

jest.mock('../../supabase', () => {
  const query = (source: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'update', 'in', 'eq', 'lte']) {
      q[m] = (...args: unknown[]) => {
        mockCalls.push([`${source}.${m}`, ...args]);
        return q;
      };
    }
    q.then = (ok: (r: unknown) => unknown, bad: (e: unknown) => unknown) =>
      Promise.resolve(mockAnswers[source]).then(ok, bad);
    return q;
  };
  return {
    supabase: {
      from: (table: string) => query(table),
      rpc: (fn: string, args: unknown) => {
        mockCalls.push([fn, args]);
        return query(fn);
      },
    },
  };
});

const row = (over: object) => ({
  id: 'n1',
  type: 'like',
  actor_id: 'a',
  post_id: 'mine',
  agg_count: 1,
  is_read: false,
  updated_at: '2027-01-02T10:00:00+00:00',
  payload: null,
  actor_username: 'riya',
  actor_display_name: 'Riya',
  post_title: 'Midnight Local',
  ...over,
});
const mine = new Set(['mine']);

beforeEach(() => {
  mockCalls = [];
  mockAnswers = {
    activity_list_v2: { data: [], error: null },
    posts: { data: [{ id: 'mine' }], error: null },
    activity_notifications: { data: null, error: null },
  };
});

describe('wording and links', () => {
  it.each([
    [{}, 'Riya liked “Midnight Local”', '/tracks/mine'],
    [{ agg_count: 2 }, 'Riya and 1 other liked “Midnight Local”', '/tracks/mine'],
    [{ agg_count: 4 }, 'Riya and 3 others liked “Midnight Local”', '/tracks/mine'],
    [{ type: 'comment', actor_display_name: ' ' }, '@riya commented on “Midnight Local”', '/tracks/mine'],
    [{ type: 'repost', actor_username: null, actor_display_name: null }, 'Someone reposted “Midnight Local”', '/tracks/mine'],
  ])('%j', (over, title, to) => {
    expect(toNotification(row(over), mine)).toMatchObject({ title, to, unread: true });
  });

  it('sends a new fan to their public profile', () => {
    expect(toNotification(row({ type: 'new_fan', post_id: null }), mine)).toMatchObject({
      title: 'Riya is a new fan',
      href: '/@riya',
    });
  });

  it.each([
    ['a like on a repost of someone else’s song', { post_id: 'other' }],
    ['a mention', { type: 'mention' }],
    ['a friend answer', { type: 'friend_accepted', post_id: null }],
    ['a type it has never heard of', { type: 'later' }],
  ])('leaves out %s', (_name, over) => {
    expect(toNotification(row(over), mine)).toBeNull();
  });
});

describe('fetchNotifications', () => {
  it('offers older ones only after a full page', async () => {
    mockAnswers.activity_list_v2 = { data: [row({})], error: null };
    expect((await fetchNotifications('me')).next).toBeNull();

    const last = '2026-12-01T00:00:00+00:00';
    const full = Array.from({ length: 100 }, (_, i) => row({ id: `n${i}`, type: 'mention', updated_at: last }));
    mockAnswers.activity_list_v2 = { data: full, error: null };
    // The cursor comes from the rows read, not the rows shown: here none are.
    expect(await fetchNotifications('me')).toEqual({ items: [], next: last });
  });

  it.each(['activity_list_v2', 'posts'])('rejects when %s fails, instead of looking empty', async source => {
    mockAnswers.activity_list_v2 = { data: [row({})], error: null };
    mockAnswers[source] = { data: null, error: { message: 'down' } };
    await expect(fetchNotifications('me')).rejects.toThrow('down');
  });
});

describe('markNotificationsRead', () => {
  it('marks only what was shown, and nothing that arrived after', async () => {
    await markNotificationsRead([
      { id: 'a', updatedAt: '2027-01-02T10:00:00+00:00' },
      { id: 'b', updatedAt: '2027-01-02T11:00:00.5+00:00' },
    ]);
    expect(mockCalls).toEqual([
      ['activity_notifications.update', { is_read: true }],
      ['activity_notifications.in', 'id', ['a', 'b']],
      ['activity_notifications.eq', 'is_read', false],
      ['activity_notifications.lte', 'updated_at', '2027-01-02T11:00:00.5+00:00'],
    ]);
  });

  it('asks nothing for an empty list', async () => {
    await markNotificationsRead([]);
    expect(mockCalls).toEqual([]);
  });
});

describe('keeping the list together', () => {
  const at = (id: string, updatedAt: string): CreatorNotification => ({
    id, updatedAt, icon: 'heart', title: id, unread: false,
  });
  const ids = (p: { items: CreatorNotification[] }) => p.items.map(n => n.id).join('');

  it('keeps older rows through a refresh, even ones pushed off the first page', () => {
    const shown = { items: [at('d', '4'), at('c', '3'), at('b', '2'), at('a', '1')], next: '1' };
    const merged = mergeLatest(shown, { items: [at('e', '5'), at('d', '4')], next: '4' });
    expect(ids(merged)).toBe('edcba');
    expect(merged.next).toBe('1');
  });

  it('drops a like that was taken back', () => {
    const shown = { items: [at('c', '3'), at('b', '2'), at('a', '1')], next: '1' };
    expect(ids(mergeLatest(shown, { items: [at('c', '3'), at('a', '1')], next: '1' }))).toBe('ca');
  });

  it('starts over when rows may be missing in between', () => {
    const page = { items: [at('z', '9')], next: '9' };
    expect(mergeLatest({ items: [at('a', '1')], next: null }, page)).toBe(page);
  });

  it('shows a row once when an old song is liked between pages', () => {
    const shown = { items: [at('a', '9'), at('c', '3')], next: '3' };
    expect(ids(appendOlder(shown, { items: [at('b', '2'), at('a', '1')], next: null }))).toBe('acb');
  });
});
