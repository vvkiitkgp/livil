/** The card's own behaviour: what each tap does, and a failure is said out loud. */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockAccept = jest.fn();
const mockToast = jest.fn();
jest.mock('../../contexts/RelationshipContext', () => ({
  useRelationships: () => ({ acceptFriendRequest: mockAccept }),
}));
jest.mock('../../contexts/ToastContext', () => ({ useToast: () => ({ showToast: mockToast }) }));
const mockSheet = jest.fn();
jest.mock('../AddUserSheet', () => ({
  __esModule: true,
  default: (props: object) => { mockSheet(props); return null; },
}));
jest.mock('../Icon', () => ({ Icon: () => null }));
jest.mock('../UsernameBadges', () => ({ __esModule: true, default: () => null }));

import PeopleYouMayKnowRow from '../PeopleYouMayKnowRow';
import type { PersonCardStatus } from '../../utils/peopleRow';

const dismiss = jest.fn();
const setChoosing = jest.fn();
const onOpenProfile = jest.fn();
function mount(status: PersonCardStatus, choosing: string | null = null) {
  const person = { id: 'riya', username: 'riya', displayName: 'Riya', avatarUrl: null, mutualCount: 2 };
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      <PeopleYouMayKnowRow
        row={{
          cards: [{ kind: 'person', id: 'riya', person, reason: '2 mutual friends', status }],
          choosing, setChoosing, dismiss,
        }}
        onOpenProfile={onOpenProfile}
        inset={16}
      />,
    );
  });
  return tree;
}
const press = (tree: TestRenderer.ReactTestRenderer, label: string) =>
  act(async () => {
    tree.root.findAll(n => n.props.accessibilityLabel === label && n.props.onPress)[0]!.props.onPress();
  });

beforeEach(() => { jest.clearAllMocks(); });

it('offers Friend or Star, without opening the profile', async () => {
  await press(mount('none'), 'Add friend, Riya');
  expect(setChoosing).toHaveBeenCalledWith('riya');
  mount('none', 'riya');
  expect(mockSheet).toHaveBeenCalledWith(expect.objectContaining({ userId: 'riya', visible: true }));
  expect(onOpenProfile).not.toHaveBeenCalled();
});

it('accepts when they asked first', async () => {
  await press(mount('pending_incoming'), 'Accept, Riya');
  expect(mockAccept).toHaveBeenCalledWith('riya');
  expect(setChoosing).not.toHaveBeenCalled();
});

it('says so when accepting fails', async () => {
  mockAccept.mockRejectedValueOnce(new Error('Network request failed'));
  await press(mount('pending_incoming'), 'Accept, Riya');
  expect(mockToast).toHaveBeenCalledWith(expect.any(String), { kind: 'error' });
});

it('opens the profile from the photo and name, and dismisses from the X', async () => {
  const tree = mount('none');
  await press(tree, 'Riya, 2 mutual friends');
  expect(onOpenProfile).toHaveBeenCalledWith('riya');
  await press(tree, "Don't suggest Riya again");
  expect(dismiss).toHaveBeenCalledWith('riya');
});
