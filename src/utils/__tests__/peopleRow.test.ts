import { buildPeopleCards, insertPeopleRow, PEOPLE_ROW_MAX } from '../peopleRow';
import type { RelationshipStatus } from '../../contexts/RelationshipContext';

const person = (id: string, mutualCount = 0) =>
  ({ id, username: id, displayName: null, avatarUrl: null, mutualCount });
const build = (
  friends: ReturnType<typeof person>[],
  people: ReturnType<typeof person>[],
  statuses: Record<string, RelationshipStatus> = {},
  dismissed: string[] = [],
) => buildPeopleCards({ friends, people, artists: [] }, id => statuses[id] ?? 'none', new Set(dismissed));

it('puts mutual friends first and says why each person is there', () => {
  expect(build([person('a', 3), person('b', 1)], [person('c', 2), person('d')]).map(c => [c.id, c.reason])).toEqual([
    ['a', '3 mutual friends'], ['b', '1 mutual friend'], ['c', '2 artists in common'], ['d', 'Suggested for you'],
  ]);
});

it('drops anyone requested, friended, starred, blocked or dismissed', () => {
  const ids = ['asked', 'friend', 'star', 'blocked', 'gone', 'asksMe', 'left'];
  const cards = build(ids.map(id => person(id, 1)), [], {
    asked: 'pending_outgoing', friend: 'friend', star: 'star', blocked: 'blocked', asksMe: 'pending_incoming',
  }, ['gone']);
  expect(cards.map(c => [c.id, c.status])).toEqual([['asksMe', 'pending_incoming'], ['left', 'none']]);
});

it('caps the row', () => {
  expect(build([], Array.from({ length: 30 }, (_, i) => person(`p${i}`)))).toHaveLength(PEOPLE_ROW_MAX);
});

it('sits after the 4th post, after the last of a shorter feed, and never in an empty one', () => {
  expect(insertPeopleRow([1, 2, 3, 4, 5], 0)).toEqual([1, 2, 3, 4, 0, 5]);
  expect(insertPeopleRow([1, 2], 0)).toEqual([1, 2, 0]);
  expect(insertPeopleRow([], 0)).toEqual([]);
  const posts = [1, 2];
  expect(insertPeopleRow(posts, null)).toBe(posts);
});
