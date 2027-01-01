/** A card goes once its person is added, but not while their sheet is still open. */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import type { RelationshipStatus } from '../../contexts/RelationshipContext';

let mockStatuses: Record<string, RelationshipStatus> = {};
let mockStatus = (id: string) => mockStatuses[id] ?? 'none';
jest.mock('../../contexts/RelationshipContext', () => ({
  useRelationships: () => ({ ready: true, status: mockStatus }),
}));
const mockDismiss = jest.fn();
jest.mock('../../services/searchDiscover', () => ({ dismissSuggestion: (id: string) => mockDismiss(id) }));

import { usePeopleCards } from '../usePeopleCards';

const person = (id: string) => ({ id, username: id, displayName: null, avatarUrl: null, mutualCount: 1 });

it('keeps the card until the sheet closes, then drops it', () => {
  const source = { friends: [person('riya'), person('sam')], people: [], artists: [] };
  let api!: ReturnType<typeof usePeopleCards>;
  function Probe() { api = usePeopleCards(source); return null; }
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => { tree = TestRenderer.create(<Probe />); });
  act(() => { api.setChoosing('riya'); });

  mockStatuses = { riya: 'pending_outgoing' };
  mockStatus = id => mockStatuses[id] ?? 'none'; // the context changes identity too
  act(() => { tree.update(<Probe />); });
  expect(api.cards.map(c => c.id)).toEqual(['riya', 'sam']); // sent, not answered yet

  act(() => { api.setChoosing(null); });
  expect(api.cards.map(c => c.id)).toEqual(['sam']);

  act(() => { api.dismiss('sam'); });
  expect(mockDismiss).toHaveBeenCalledWith('sam');
  expect(api.cards).toEqual([]);
});
