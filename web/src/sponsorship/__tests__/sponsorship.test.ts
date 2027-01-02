import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { daysText, dayText, indiaToday } from '../days';
import { errorText, SponsorshipError } from '../errors';
import { priceText, rupees } from '../money';
import { optionsFor } from '../options';
import { callSponsorship } from '../rpc';
import { requestStatus } from '../status';
import type { ItemState, RequestItem, RequestPhase } from '../types';

let mockAnswer: { data: unknown; error: { message: string } | null };

jest.mock('../../supabase', () => ({ supabase: { rpc: async () => mockAnswer } }));

describe('money', () => {
  it('shows whole rupees with Indian commas, and paise only when there are any', () => {
    expect(rupees(12345600)).toBe('₹1,23,456');
    expect(rupees(-250050)).toBe('−₹2,500.50');
  });

  it('calls a price of zero free, but not a balance of zero', () => {
    expect(priceText(0)).toBe('Free');
    expect(rupees(0)).toBe('₹0');
  });
});

describe('days', () => {
  it('changes at midnight in India, not in UTC', () => {
    expect(indiaToday(new Date('2027-01-02T18:29:00Z'))).toBe('2027-01-02');
    expect(indiaToday(new Date('2027-01-02T18:30:00Z'))).toBe('2027-01-03');
  });

  it('joins three or more days in a row and says each month once', () => {
    const text = (days: string[]) => daysText(days, '2027');
    expect(text([])).toBe('');
    expect(text(['2027-01-14'])).toBe('14 Jan');
    expect(text(['2027-01-15', '2027-01-14'])).toBe('14 and 15 Jan');
    expect(text(['2027-01-14', '2027-01-15', '2027-01-16', '2027-01-20', '2027-02-02'])).toBe(
      '14–16, 20 Jan and 2 Feb',
    );
    expect(text(['2027-01-30', '2027-01-31', '2027-02-01'])).toBe('30 Jan – 1 Feb');
  });

  it('adds the year only when it is another one', () => {
    expect(dayText('2028-03-01', '2027')).toBe('1 Mar 2028');
  });
});

describe('ad options', () => {
  it('offers the cover on audio only and the pill on video only', () => {
    expect(optionsFor('audio')).toEqual(['cover', 'preroll', 'notification']);
    expect(optionsFor('video')).toEqual(['pill', 'preroll', 'notification']);
  });
});

describe('requestStatus', () => {
  const at = (phase: RequestPhase, ...states: ItemState[]) =>
    requestStatus({ phase, items: states.map(state => ({ state }) as RequestItem) });

  it('follows the phase until the artist answers', () => {
    expect(at('in_review', 'pending')).toBe('review');
    expect(at('with_artist', 'pending')).toBe('artist');
    expect(at('rejected', 'ad_rejected')).toBe('rejected_livil');
    expect(at('cancelled', 'cancelled')).toBe('cancelled');
  });

  it('reads the dates once it is answered', () => {
    expect(at('answered', 'accepted', 'completed')).toBe('all_set');
    expect(at('answered', 'accepted', 'declined')).toBe('partly');
    expect(at('answered', 'declined', 'declined')).toBe('rejected_artist');
    expect(at('answered', 'declined', 'expired')).toBe('rejected_artist');
    expect(at('answered', 'completed', 'stopped')).toBe('all_set');
    expect(at('answered', 'stopped', 'stopped')).toBe('stopped');
    expect(at('answered', 'song_removed', 'declined')).toBe('song_removed');
  });

  it('separates dates that passed from a song that went away', () => {
    expect(at('closed', 'expired')).toBe('expired');
    expect(at('closed', 'song_removed', 'expired')).toBe('song_removed');
  });
});

describe('errors', () => {
  it('carries the database code and never shows unknown text', async () => {
    mockAnswer = { data: null, error: { message: 'slot_taken' } };
    const taken = await callSponsorship('sponsor_send_request').catch((e: unknown) => e);
    expect(errorText(taken, 'sponsor')).toMatch(/already has one of these dates/);
    expect(errorText(taken, 'artist')).toMatch(/Premium/);
    const secret = new SponsorshipError('relation "x" does not exist');
    expect(errorText(secret, 'sponsor')).toMatch(/^Something went wrong/);
    expect(errorText(new SponsorshipError('constructor'), 'sponsor')).toMatch(/^Something went wrong/);
  });

  it('has words for every code the database can raise outside the Livil pages', () => {
    const dir = join(__dirname, '../../../../supabase/migrations');
    const codes = readdirSync(dir)
      .filter(f => /_sponsorship_(accounts|bookings|settlement|dashboards)\.sql$/.test(f))
      .flatMap(f => [...readFileSync(join(dir, f), 'utf8').matchAll(/raise exception '([a-z_]+)'/g)])
      .map(m => m[1]!);
    expect(codes.length).toBeGreaterThan(30);
    const livilOnly = ['already_reviewed', 'bad_kind', 'check_preroll_length', 'not_authorised', 'not_for_yourself', 'reason_missing'];
    const missing = [...new Set(codes)].filter(
      c => !livilOnly.includes(c) && errorText(new SponsorshipError(c), 'sponsor').startsWith('Something went wrong'),
    );
    expect(missing).toEqual([]);
  });
});
