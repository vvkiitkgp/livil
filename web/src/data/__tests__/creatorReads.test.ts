import { fetchPlaysByDay, windowForDays } from '../analytics';
import {
  fetchCreatorPosts,
  fetchCreatorProfile,
  fetchCreatorTotals,
  fetchPostDetail,
  fetchProfileLinks,
} from '../creator';

let mockResult: { data: unknown; error: { message: string; code?: string } | null };

jest.mock('../../supabase', () => {
  // Every builder method returns the builder, and awaiting it gives `mockResult`.
  const query: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'limit', 'maybeSingle']) query[m] = () => query;
  query.then = (ok: (r: unknown) => unknown, bad: (e: unknown) => unknown) =>
    Promise.resolve(mockResult).then(ok, bad);
  return { supabase: { from: () => query, rpc: () => query } };
});

describe('a failed read', () => {
  beforeEach(() => {
    mockResult = { data: null, error: { message: 'down' } };
  });

  // The profile editor saves what it loaded, so an empty list here would delete real links.
  it.each([
    ['links', () => fetchProfileLinks('u')],
    ['profile', () => fetchCreatorProfile('u')],
    ['songs', () => fetchCreatorPosts('u', 5)],
    ['totals', () => fetchCreatorTotals('u')],
    ['one song', () => fetchPostDetail('p', 'u')],
    ['plays', () => fetchPlaysByDay({ window: windowForDays(7), excludeSelf: false })],
  ])('rejects instead of looking empty: %s', async (_name, read) => {
    await expect(read()).rejects.toThrow('down');
  });
});

it('treats a malformed song id as not found', async () => {
  mockResult = { data: null, error: { message: 'bad uuid', code: '22P02' } };
  await expect(fetchPostDetail('nope', 'u')).resolves.toBeNull();
});
