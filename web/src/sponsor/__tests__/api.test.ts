const mockRpc = jest.fn();
const mockUpload = jest.fn();
const mockSignUp = jest.fn();
jest.mock('../../supabase', () => ({
  supabase: { rpc: (...a: unknown[]) => mockRpc(...a), storage: { from: () => ({ upload: mockUpload }) }, auth: { signUp: (a: unknown) => mockSignUp(a) } },
}));
jest.mock('../../basePath', () => ({ studioUrl: (p: string) => `https://site.test/studio${p}`, studioPath: (p: string) => p }));
jest.mock('../../auth/signIn', () => ({ isTransportFailure: () => false }));

import { fetchSongs, fetchSponsorMe, uploadAdFile } from '../api';
import { cameToAdvertise, signUpSponsor } from '../signIn';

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

it('signs up without a username, marks the login, and notices an email in use', async () => {
  mockSignUp.mockResolvedValueOnce({ data: { user: { identities: [{}] }, session: null }, error: null });
  await expect(signUpSponsor(' a@b.test ', 'pass1234')).resolves.toEqual({ confirm: true });
  const sent = mockSignUp.mock.calls[0][0];
  expect(sent.email).toBe('a@b.test');
  expect(sent.options.emailRedirectTo).toBe('https://site.test/studio/sponsor');
  expect(sent.options.data).not.toHaveProperty('username');
  expect(cameToAdvertise({ user_metadata: sent.options.data })).toBe(true);
  expect(cameToAdvertise({})).toBe(false);

  mockSignUp.mockResolvedValueOnce({ data: { user: { identities: [] }, session: null }, error: null });
  await expect(signUpSponsor('a@b.test', 'pass1234')).resolves.toHaveProperty('problem');
});
