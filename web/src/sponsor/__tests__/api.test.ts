const mockRpc = jest.fn();
const mockUpload = jest.fn();
const mockDownload = jest.fn();
const mockSign = jest.fn();
const mockSignUp = jest.fn();
const mockVerify = jest.fn();
const mockUpdate = jest.fn();
const mockProfile = jest.fn();
const mockRange = jest.fn();
jest.mock('../../supabase', () => ({
  supabase: { rpc: (...a: unknown[]) => mockRpc(...a), from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mockProfile, order: () => ({ range: (...a: unknown[]) => mockRange(...a) }) }) }) }), storage: { from: () => ({ upload: mockUpload, download: mockDownload, createSignedUrl: mockSign }) }, auth: {
      signUp: (a: unknown) => mockSignUp(a),
      verifyOtp: (a: unknown) => mockVerify(a),
      updateUser: (a: unknown) => mockUpdate(a),
    } },
}));
jest.mock('../../basePath', () => ({ studioUrl: (p: string) => `https://site.test/studio${p}`, studioPath: (p: string) => p }));
jest.mock('../../data/creator', () => ({ fetchCreatorTotals: async () => ({ tracks: 2, plays: 50 }) }));
jest.mock('../../auth/signIn', () => ({ isTransportFailure: () => false }));

import { fetchSongArtist, fetchSongPlays, fetchSongReactions, fetchSongs, fetchSponsorMe, uploadAdFile } from '../api';
import { liveSource } from '../data';
import { adFileUrl } from '../../sponsorship/rpc';
import { cameToAdvertise, checkEmailCode, choosePassword, needsPassword, sendEmailCode } from '../signIn';

beforeEach(() => jest.resetAllMocks());

it('reads every page of songs and lists one that moved between pages once', async () => {
  const page = Array.from({ length: 100 }, (_, i) => ({ track_id: `s${i}` }));
  mockRpc
    .mockResolvedValueOnce({ data: page, error: null })
    .mockResolvedValueOnce({ data: [{ track_id: 's99' }, { track_id: 'last' }], error: null });
  const songs = await fetchSongs();
  expect(songs).toHaveLength(101);
  expect(mockRpc.mock.calls.map(c => c[1].p_offset)).toEqual([0, 100]);
});

it('takes a server without sponsorships as "not a sponsor", and nothing else', async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'Could not find the function public.sponsor_me' } });
  await expect(fetchSponsorMe()).resolves.toBeNull();
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'network' } });
  await expect(fetchSponsorMe()).rejects.toThrow();
});

it('uploads a file once, and again only after it failed', async () => {
  const file = { name: 'ad.png', type: 'image/png', size: 10 } as File;
  mockUpload.mockResolvedValueOnce({ error: new Error('offline') }).mockResolvedValue({ error: null });
  await expect(uploadAdFile('me', file)).rejects.toThrow('offline');
  const path = await uploadAdFile('me', file);
  expect(path).toMatch(/^me\/[0-9a-f-]{36}\.png$/);
  await expect(uploadAdFile('me', file)).resolves.toBe(path);
  expect(mockUpload).toHaveBeenCalledTimes(2);
});

it('emails a code without a username, marks the login, and notices an email in use', async () => {
  mockSignUp.mockResolvedValueOnce({ data: { user: { identities: [{}] }, session: null }, error: null });
  await expect(sendEmailCode(' a@b.test ')).resolves.toEqual({ sent: true });
  const sent = mockSignUp.mock.calls[0][0];
  expect(sent.email).toBe('a@b.test');
  expect(sent.options.emailRedirectTo).toBe('https://site.test/studio/sponsor');
  expect(sent.options.data).not.toHaveProperty('username');
  expect(cameToAdvertise({ user_metadata: sent.options.data })).toBe(true);
  expect(needsPassword({ user_metadata: sent.options.data })).toBe(true);
  expect(cameToAdvertise({})).toBe(false);

  mockSignUp.mockResolvedValueOnce({ data: { user: { identities: [] }, session: null }, error: null });
  await expect(sendEmailCode('a@b.test')).resolves.toMatchObject({ inUse: true });
});

it('checks the code, then replaces the random password and the mark', async () => {
  mockVerify.mockResolvedValueOnce({ error: { code: 'otp_expired', message: 'Token has expired or is invalid' } });
  await expect(checkEmailCode('a@b.test', '123456')).resolves.toMatch(/code is not right/);
  mockVerify.mockResolvedValueOnce({ error: null });
  await expect(checkEmailCode('a@b.test', '123456')).resolves.toBeNull();
  expect(mockVerify).toHaveBeenLastCalledWith({ email: 'a@b.test', token: '123456', type: 'email' });

  mockUpdate.mockResolvedValueOnce({ error: null });
  await expect(choosePassword('pass1234')).resolves.toBeNull();
  const saved = mockUpdate.mock.calls[0][0];
  expect(saved.password).toBe('pass1234');
  expect(needsPassword({ user_metadata: saved.data })).toBe(false);
});

it('shows a picture from a download, so an ad blocker cannot see its address', async () => {
  const create = jest.spyOn(URL, 'createObjectURL').mockReturnValue('blob:1');
  mockDownload.mockResolvedValueOnce({ data: null, error: new Error('offline') }).mockResolvedValue({ data: {}, error: null });
  await expect(adFileUrl('me/a.png')).rejects.toThrow('offline');
  await expect(adFileUrl('me/a.png')).resolves.toBe('blob:1');
  await expect(adFileUrl('me/a.png')).resolves.toBe('blob:1');
  expect(mockDownload).toHaveBeenCalledTimes(2);
  expect(mockSign).not.toHaveBeenCalled();

  mockSign.mockResolvedValueOnce({ data: { signedUrl: 'https://x/a.mp3' }, error: null });
  await expect(adFileUrl('me/a.mp3')).resolves.toBe('https://x/a.mp3');
  create.mockRestore();
});

it('shows the artist with the verified date, and without it on a server that cannot say', async () => {
  mockProfile.mockResolvedValue({ data: { username: 'riya', display_name: '', followers_count: 7 }, error: null });
  let date: unknown = { data: '2026-12-12', error: null };
  mockRpc.mockImplementation(async (name: string) => {
    if (name === 'badges_for_profiles') return { data: [{ user_id: 'a', badge: 'verified' }], error: null };
    return name === 'sponsor_artist_verified_on' ? date : { data: 3, error: null };
  });
  await expect(fetchSongArtist('a')).resolves.toMatchObject({ name: 'riya', verified: true, verifiedOn: '2026-12-12', fans: 7, friends: 3, plays: 50 });
  date = { data: null, error: { message: 'Could not find the function' } };
  await expect(fetchSongArtist('a')).resolves.toMatchObject({ verified: true, verifiedOn: null });
});

it('adds up likes and reposts over every page of a song\'s posts, and fails whole', async () => {
  const full = Array.from({ length: 1000 }, () => ({ likes_count: 1, reposts_count: 0 }));
  mockRange
    .mockResolvedValueOnce({ data: full, error: null })
    .mockResolvedValueOnce({ data: [{ likes_count: 5, reposts_count: 2 }], error: null });
  await expect(fetchSongReactions('t')).resolves.toEqual({ likes: 1005, reposts: 2 });
  expect(mockRange.mock.calls).toEqual([[0, 999], [1000, 1999]]);
  mockRange.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
  await expect(fetchSongReactions('t')).rejects.toThrow('offline');
});

it('asks the server for a search, and opens a found song the list did not have', async () => {
  const song = (id: string) => ({ track_id: id });
  mockRpc.mockImplementation(async (_: string, a: { p_search: string | null }) => ({ data: [song(a.p_search ? 'new' : 'old')], error: null }));
  const source = liveSource();
  await source.songs();
  await expect(source.song('new')).resolves.toBeUndefined();
  await expect(source.songs('ne')).resolves.toEqual([song('new')]);
  await expect(source.song('new')).resolves.toEqual(song('new'));
  await expect(source.song('old')).resolves.toEqual(song('old'));
  expect(mockRpc.mock.calls.map(c => c[1].p_search)).toEqual([null, 'ne']);
});

it('takes a server without the plays function as "cannot say", and nothing else', async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'Could not find the function public.sponsor_song_plays' } });
  await expect(fetchSongPlays('t')).resolves.toBeNull();
  mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'song_not_open' } });
  await expect(fetchSongPlays('t')).rejects.toThrow();
});
