import type { ItemState, RequestItem, RequestPhase, SponsorshipRequest } from '../../sponsorship/types';
import {
  answerBy,
  cellOf,
  daysOf,
  groupOf,
  holdersOf,
  isLocked,
  parseRupees,
  rivalsOf,
  rupeesText,
  statusOf,
  stillNeeded,
  type ArtistMe,
} from '../rules';

const TODAY = '2027-01-10';
let n = 0;
const item = (date: string, state: ItemState = 'pending', more: Partial<RequestItem> = {}): RequestItem => ({
  id: `i${++n}`, option: 'cover', date, price_paise: 30000, state, needs_review: false, taken: false, ...more,
});
const request = (phase: RequestPhase, items: RequestItem[], more: Partial<SponsorshipRequest> = {}) =>
  ({ id: `r${++n}`, phase, track_id: 't1', items, ...more }) as SponsorshipRequest;

describe('one date', () => {
  const cell = (i: RequestItem, phase: RequestPhase = 'with_artist') => cellOf(request(phase, [i]), i, TODAY);

  it('can be accepted until the day is over, today included', () => {
    expect(cell(item('2027-01-10'))).toBe('open');
    expect(cell(item('2027-01-09'))).toBe('missed');
  });

  it('is locked only when the server says the place is taken', () => {
    expect(cell(item('2027-01-12', 'pending', { taken: true }))).toBe('locked');
    expect(cell(item('2027-01-09', 'pending', { taken: true }))).toBe('missed');
  });

  it('is not called paid until the server has paid it', () => {
    expect(cell(item('2027-01-09', 'accepted'), 'answered')).toBe('settling');
    expect(cell(item('2027-01-09', 'accepted', { needs_review: true }), 'answered')).toBe('checking');
    expect(cell(item('2027-01-09', 'completed'), 'answered')).toBe('paid');
  });
});

describe('a whole request', () => {
  const status = (phase: RequestPhase, ...items: RequestItem[]) => statusOf(request(phase, items), TODAY);

  it('waits while any date is still ahead, and stops waiting before the job closes it', () => {
    expect(status('with_artist', item('2027-01-09'), item('2027-01-11'))).toBe('waiting');
    expect(status('with_artist', item('2027-01-11', 'pending', { taken: true }))).toBe('waiting');
    expect(status('with_artist', item('2027-01-08'), item('2027-01-09'))).toBe('missed');
  });

  it('tells all, part and none apart', () => {
    expect(status('answered', item('2027-01-11', 'accepted'))).toBe('accepted');
    expect(status('answered', item('2027-01-11', 'accepted'), item('2027-01-12', 'declined'))).toBe('part');
    expect(status('answered', item('2027-01-09', 'expired'), item('2027-01-12', 'declined'))).toBe('rejected');
  });

  it('names what ended it', () => {
    expect(status('answered', item('2027-01-08', 'completed'), item('2027-01-11', 'song_removed'))).toBe('removed');
    expect(status('answered', item('2027-01-11', 'stopped'))).toBe('stopped');
    expect(status('rejected', item('2027-01-11', 'ad_rejected'))).toBe('withdrawn');
    expect(status('cancelled', item('2027-01-11', 'cancelled'))).toBe('cancelled');
    expect(status('closed', item('2027-01-09', 'expired'))).toBe('missed');
    expect(status('closed', item('2027-01-11', 'cancelled'))).toBe('cancelled');
    expect(status('closed', item('2027-01-11', 'song_removed'))).toBe('removed');
  });

  it('stays under Accepted while a date is still to run after Livil stopped another', () => {
    const r = request('answered', [item('2027-01-11', 'stopped'), item('2027-01-12', 'accepted')]);
    expect(statusOf(r, TODAY)).toBe('stopped');
    expect(groupOf(r, TODAY)).toBe('accepted');
    expect(groupOf(request('answered', [item('2027-01-11', 'stopped')]), TODAY)).toBe('closed');
  });

  it('must be answered by its first open date', () => {
    expect(answerBy(request('with_artist', [item('2027-01-14'), item('2027-01-09'), item('2027-01-12')]), TODAY)).toBe('2027-01-12');
  });
});

describe('two sponsors, one place', () => {
  const mine = request('with_artist', [item('2027-01-12')]);
  const other = request('with_artist', [item('2027-01-12'), item('2027-01-13')]);
  const otherSong = request('with_artist', [item('2027-01-12')], { track_id: 't2' });
  const otherAd = request('with_artist', [item('2027-01-12', 'pending', { option: 'preroll' })]);
  const holder = request('answered', [item('2027-01-12', 'accepted')]);
  const all = [mine, other, otherSong, otherAd, holder];

  it('finds who else wants it: same song, ad and day only', () => {
    const rivals = rivalsOf(mine, mine.items, all, TODAY);
    expect(rivals.map(x => x.request.id)).toEqual([other.id]);
    expect(rivals[0]!.items.map(i => i.date)).toEqual(['2027-01-12']);
  });

  it('finds who already has it', () => {
    expect(holdersOf(mine, mine.items, all).map(x => x.id)).toEqual([holder.id]);
  });
});

describe('prices', () => {
  it('ignores paise instead of reading them as more rupees', () => {
    expect(parseRupees('300.50')).toBe(30000);
    expect(parseRupees('1,000')).toBe(100000);
  });

  it('keeps an empty box and a zero apart', () => {
    expect(parseRupees('')).toBeNull();
    expect(parseRupees('0')).toBe(0);
    expect(parseRupees('1,500')).toBe(150000);
    expect(rupeesText(undefined)).toBe('');
    expect(rupeesText(0)).toBe('0');
  });
});

describe('who can earn', () => {
  const me = (more: Partial<ArtistMe>): ArtistMe => ({
    verified: true, people: 120, people_needed: 100, eligible: true, premium_until: null, ...more,
  });

  it('keeps bookings and money in reach of someone who stopped qualifying', () => {
    const lost = me({ verified: false, eligible: false });
    expect(isLocked('wallet', lost, true)).toBe(false);
    expect(isLocked('requests', lost, true)).toBe(false);
    expect(isLocked('songs', lost, true)).toBe(true);
    expect(isLocked('wallet', lost, false)).toBe(true);
    expect(isLocked('songs', me({}), false)).toBe(false);
  });

  it('says what is missing', () => {
    expect(stillNeeded(me({ verified: false, people: 64, eligible: false }))).toBe('the verified badge and 36 more people');
    expect(stillNeeded(me({ people: 99, eligible: false }))).toBe('1 more person');
    expect(stillNeeded(me({ people_needed: null, eligible: false }))).toBe('');
  });
});

describe('calendar days', () => {
  it('puts booked before waiting, and leaves out what will not run', () => {
    const waiting = request('with_artist', [item('2027-01-12'), item('2027-01-09')]);
    const booked = request('answered', [item('2027-01-12', 'accepted'), item('2027-01-13', 'declined'), item('2027-01-08', 'completed')]);
    const days = daysOf([waiting, booked], TODAY);
    expect(days.get('2027-01-12')!.map(e => e.kind)).toEqual(['booked', 'waiting']);
    expect(days.get('2027-01-08')!.map(e => e.kind)).toEqual(['done']);
    expect(days.has('2027-01-09')).toBe(false);
    expect(days.has('2027-01-13')).toBe(false);
  });
});
