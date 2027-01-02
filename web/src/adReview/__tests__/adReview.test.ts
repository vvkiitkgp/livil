const mockRpc = jest.fn();
jest.mock('../../supabase', () => ({ supabase: { rpc: (...a: unknown[]) => mockRpc(...a) } }));

import { readdirSync, readFileSync } from 'fs';
import { SponsorshipError } from '../../sponsorship/errors';
import type { RequestItem, RequestPhase } from '../../sponsorship/types';
import { approveAd, fetchAdForReview, fetchAdQueue, rejectAd } from '../api';
import {
  firstDate,
  hostOf,
  isOutOfDate,
  isTooLong,
  outcomeOf,
  reviewErrorText,
  totalOf,
} from '../rules';

const ID = '5b8ec821-80cf-4a30-8cc5-76a7f6912116';
const item = (date: string, over: Partial<RequestItem> = {}): RequestItem => ({
  id: date,
  option: 'cover',
  date,
  price_paise: 0,
  state: 'pending',
  needs_review: false,
  taken: false,
  ...over,
});
const ok = (data: unknown) => ({ data, error: null });
const refused = (message: string) => ({ data: null, error: { message } });
const answers = (byName: Record<string, unknown>) =>
  mockRpc.mockImplementation((fn: string) => Promise.resolve(byName[fn]));

beforeEach(() => jest.resetAllMocks());

describe('reading', () => {
  it('reads only what waits for a check', async () => {
    answers({ sponsorship_ops_queue: ok({ waiting: [{ id: 'a' }], undecided: [{ id: 'b' }] }) });
    await expect(fetchAdQueue()).resolves.toEqual([{ id: 'a' }]);
  });

  it('opens one ad with the queue behind it', async () => {
    answers({ sponsorship_ops_queue: ok({ waiting: [{ id: 'a' }] }), sponsorship_request: ok({ id: ID }) });
    await expect(fetchAdForReview(ID)).resolves.toEqual({ ad: { id: ID }, queue: [{ id: 'a' }] });
  });

  it('shows nothing to an artist or sponsor who may read the request but is not ops', async () => {
    answers({ sponsorship_ops_queue: refused('not_authorised'), sponsorship_request: ok({ id: ID }) });
    await expect(fetchAdForReview(ID)).resolves.toBeNull();
  });

  it('tells a missing ad from a failed load', async () => {
    await expect(fetchAdForReview('nonsense')).resolves.toBeNull();
    expect(mockRpc).not.toHaveBeenCalled();
    answers({ sponsorship_ops_queue: ok({ waiting: [] }), sponsorship_request: refused('not_found') });
    await expect(fetchAdForReview(ID)).resolves.toBeNull();
    answers({ sponsorship_ops_queue: refused('Failed to fetch'), sponsorship_request: ok({}) });
    await expect(fetchAdForReview(ID)).rejects.toThrow('Failed to fetch');
  });
});

it('sends the answer, and the length check only as it was ticked', async () => {
  mockRpc.mockResolvedValue(ok(null));
  await approveAd(ID, false);
  await approveAd(ID, true);
  await rejectAd(ID, 'The link doesn’t open.');
  expect(mockRpc.mock.calls).toEqual([
    ['sponsorship_ops_review', { p_request_id: ID, p_approve: true, p_preroll_checked: false }],
    ['sponsorship_ops_review', { p_request_id: ID, p_approve: true, p_preroll_checked: true }],
    ['sponsorship_ops_review', { p_request_id: ID, p_approve: false, p_reason: 'The link doesn’t open.' }],
  ]);
});

describe('what the reviewer reads', () => {
  it('points out an ad that starts today or tomorrow', () => {
    const on = (...items: RequestItem[]) => firstDate({ items }, '2027-01-31');
    expect(on(item('2027-02-04'), item('2027-02-01'))).toEqual({ text: 'Starts tomorrow', urgent: true });
    expect(on(item('2027-01-31'))).toEqual({ text: 'Starts today', urgent: true });
    expect(on(item('2027-02-02'))?.urgent).toBe(false);
    expect(on(item('2027-01-30'), item('2027-02-01', { state: 'expired' }))).toBeNull();
  });

  it('adds up every date and allows an encoder half a second', () => {
    expect(totalOf({ items: [item('a', { price_paise: 60000 }), item('b', { price_paise: 500 })] })).toBe(60500);
    expect([4, 10, 10.5, 10.6].map(isTooLong)).toEqual([false, false, false, true]);
  });

  it('opens web addresses only', () => {
    expect(hostOf('https://good.example/login?x=1')).toBe('good.example');
    expect(hostOf('https://paypal.com@evil.example/')).toBe('evil.example');
    // eslint-disable-next-line no-script-url
    expect(['javascript:alert(1)', 'http://a.example', 'nonsense'].map(hostOf)).toEqual([null, null, null]);
  });

  it('has an outcome for every phase but the one that waits', () => {
    const at = (phase: RequestPhase, over = {}) => outcomeOf({ phase, items: [item('2027-01-01')], reviewed_at: null, ...over });
    expect(at('in_review')).toBeNull();
    expect(at('with_artist')?.title).toBe('Approved');
    expect(at('answered')?.title).toBe('Approved');
    expect(at('rejected')?.title).toBe('Rejected');
    expect(at('cancelled')?.text).toMatch(/never saw it/);
    expect(at('cancelled', { reviewed_at: '2027-01-01T00:00:00Z' })?.text).not.toMatch(/never saw it/);
    expect(at('closed')?.text).toMatch(/dates passed/);
    expect(at('closed', { items: [item('2027-01-01', { state: 'song_removed' })] })?.text).toMatch(/song/);
  });

  it('has words for every refusal the review can raise, and hides any other text', () => {
    const dir = `${__dirname}/../../../../supabase/migrations/`;
    const sql = readdirSync(dir).filter(f => f > '2027').sort().map(f => readFileSync(dir + f, 'utf8')).join('\n');
    const bodies = sql.split(/create or replace function public\.sponsorship_ops_review\(/).slice(1);
    const body = bodies[bodies.length - 1]!.split('end $$;')[0]!;
    const codes = [...body.matchAll(/raise exception '(\w+)'/g)].map(m => m[1]!);
    expect(codes.length).toBeGreaterThan(5);
    const fallback = reviewErrorText(new Error('duplicate key value'));
    for (const code of [...codes, 'not_authorised'].filter(c => c !== 'bad_request')) {
      expect([code, reviewErrorText(new SponsorshipError(code))]).not.toEqual([code, fallback]);
    }
    expect(reviewErrorText(new SponsorshipError('toString'))).toBe(fallback);
  });

  it('reloads only when someone else got there first', () => {
    expect(isOutOfDate(new SponsorshipError('already_reviewed'))).toBe(true);
    expect(isOutOfDate(new SponsorshipError('already_answered'))).toBe(true);
    expect(isOutOfDate(new SponsorshipError('song_not_open'))).toBe(false);
    expect(isOutOfDate(new Error('offline'))).toBe(false);
  });
});
