/** Whoever asks to be a friend can be looked at before they are accepted (owner, 2027-01-01). */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

let mockFocus: () => void = () => {};
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: () => {} }),
  useFocusEffect: (cb: () => void) => {
    mockFocus = cb;
    jest.requireActual('react').useEffect(() => { cb(); }, [cb]);
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../../components/Icon', () => ({ Icon: () => null }));
jest.mock('../../../components/UsernameBadges', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../components/FeedEndMessage', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../components/FloatingPlayer', () => ({ FLOATING_PLAYER_HEIGHT: 64 }));
const mockAccept = jest.fn();
jest.mock('../../../contexts/RelationshipContext', () => ({
  useRelationships: () => ({ acceptFriendRequest: mockAccept, rejectFriendRequest: jest.fn() }),
}));
const mockList = jest.fn();
jest.mock('../../../services/relationships', () => ({ listIncomingFriendRequests: () => mockList() }));
const mockOpenProfile = jest.fn();
jest.mock('../../../hooks/useOpenProfile', () => ({ useOpenProfile: () => mockOpenProfile }));

import FriendRequestsScreen from '../FriendRequestsScreen';

const labelled = (tree: TestRenderer.ReactTestRenderer, label: string) =>
  tree.root.findAll(n => n.props.accessibilityLabel === label && n.props.onPress);

it('opens the profile from the row, and drops a request answered there', async () => {
  mockList.mockResolvedValueOnce([
    { otherUserId: 'riya', username: 'riya', displayName: 'Riya', avatarUrl: null, createdAt: '2027-01-01' },
  ]);
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => { tree = TestRenderer.create(<FriendRequestsScreen />); });
  await act(async () => { labelled(tree, "View Riya's profile")[0]!.props.onPress(); });
  expect(mockOpenProfile).toHaveBeenCalledWith('riya');
  expect(mockAccept).not.toHaveBeenCalled();

  mockList.mockResolvedValueOnce([]);
  await act(async () => { mockFocus(); });
  expect(labelled(tree, "View Riya's profile")).toHaveLength(0);
});
