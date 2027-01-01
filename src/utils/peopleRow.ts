import type { RelationshipStatus } from '../contexts/RelationshipContext';
import type { DiscoverPeople, SuggestedPerson } from '../services/searchDiscover';

/** Most cards in the row, and how many people to ask the server for per section. */
export const PEOPLE_ROW_MAX = 15;
/** The row sits in the Home feed after this many posts. */
export const PEOPLE_ROW_AFTER_POSTS = 4;

/**
 * One card. A union so the coming kinds (sync contacts, from contacts, invite) are new members
 * here and a new case in PeopleYouMayKnowRow, without touching the screens that show the row.
 */
export type PeopleCard = {
  kind: 'person';
  id: string;
  person: SuggestedPerson;
  /** Why they are suggested. */
  reason: string;
  status: PersonCardStatus;
};

export type PersonCardStatus = Extract<RelationshipStatus, 'none' | 'pending_incoming'>;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The row's cards: mutual friends, then artists in common, then everyone else (the server's own
 * order). Anyone already requested, friended, starred or blocked is left out, so a card goes as
 * soon as it has done its job.
 *
 * `choosing` keeps its card: a request shows as sent the moment it is tapped, before the server
 * answers, and removing the card then would close its sheet and lose the error if it fails.
 */
export function buildPeopleCards(
  source: DiscoverPeople,
  status: (userId: string) => RelationshipStatus,
  dismissed: ReadonlySet<string>,
  choosing: string | null = null,
): PeopleCard[] {
  const cards: PeopleCard[] = [];
  const add = (person: SuggestedPerson, reason: string) => {
    if (dismissed.has(person.id)) { return; }
    const s = status(person.id);
    const open = s === 'none' || s === 'pending_incoming';
    if (!open && person.id !== choosing) { return; }
    cards.push({ kind: 'person', id: person.id, person, reason, status: open ? s : 'none' });
  };
  for (const p of source.friends) {
    add(p, plural(p.mutualCount, 'mutual friend', 'mutual friends'));
  }
  for (const p of source.people) {
    add(p, p.mutualCount > 0
      ? plural(p.mutualCount, 'artist in common', 'artists in common')
      : 'Suggested for you');
  }
  return cards.slice(0, PEOPLE_ROW_MAX);
}

/** Puts `row` after the 4th post, or after the last one in a shorter feed. Never in an empty feed. */
export function insertPeopleRow<T>(posts: T[], row: T | null): T[] {
  if (row === null || posts.length === 0) { return posts; }
  return [...posts.slice(0, PEOPLE_ROW_AFTER_POSTS), row, ...posts.slice(PEOPLE_ROW_AFTER_POSTS)];
}
