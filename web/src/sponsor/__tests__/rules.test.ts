import type { RequestItem, SponsorshipRequest } from '../../sponsorship/types';
import type { SongDates, SponsorAccount, SponsorSong } from '../api';
import { cleanCompany, companyErrors, EMPTY_COMPANY } from '../company';
import { fileExtension, fileProblem, isTooShort, MAX_MB_TO_TRIM, needsTrim } from '../files';
import { clock, fitInside } from '../trim';
import { toSponsorNews } from '../news';
import {
  bookingLines,
  cleanLink,
  filterSongs,
  hasPremium,
  hasRun,
  indiaDay,
  isLink,
  isLocked,
  itemStatus,
  lowestPrice,
  moneyOf,
  NO_FILTER,
  pickDay,
  requestGroup,
  searchSongs,
  stageOf,
  stepsOf,
} from '../rules';

jest.mock('../../supabase', () => ({ supabase: {} }));

const item = (over: Partial<RequestItem> = {}): RequestItem => ({
  id: 'i',
  option: 'cover',
  date: '2027-01-10',
  price_paise: 30000,
  state: 'pending',
  needs_review: false,
  taken: false,
  ...over,
});
const request = (over: Partial<SponsorshipRequest> = {}) =>
  ({
    id: 'r',
    phase: 'in_review',
    created_at: '2027-01-02T10:00:00Z',
    answered_at: null,
    reviewed_at: null,
    items: [item()],
    ...over,
  }) as SponsorshipRequest;

describe('what is open', () => {
  const account = (premium_until: string | null) => ({ premium_until }) as SponsorAccount;

  it('needs an end date that has not passed', () => {
    const now = Date.parse('2027-01-02T00:00:00Z');
    expect(hasPremium(account(null), now)).toBe(false);
    expect(hasPremium(account('2027-01-01T00:00:00Z'), now)).toBe(false);
    expect(hasPremium(account('2027-01-03T00:00:00Z'), now)).toBe(true);
  });

  it('opens only premium and the company before the first premium', () => {
    const stage = stageOf(false, false);
    expect((['premium', 'company'] as const).every(p => !isLocked(p, stage))).toBe(true);
    expect((['home', 'songs', 'requests', 'results', 'wallet'] as const).every(p => isLocked(p, stage))).toBe(true);
  });

  it('closes only the songs after premium ends', () => {
    const stage = stageOf(false, true);
    expect(isLocked('songs', stage)).toBe(true);
    expect((['home', 'requests', 'results', 'wallet'] as const).some(p => isLocked(p, stage))).toBe(false);
  });
});

describe('a request', () => {
  it('splits its money into parts that add up', () => {
    const items = [
      item({ state: 'accepted' }),
      item({ state: 'completed' }),
      item({ state: 'declined' }),
      item({ state: 'stopped', price_paise: 10000 }),
    ];
    expect(moneyOf({ items })).toEqual({ total: 100000, hold: 30000, paid: 30000, back: 40000 });
  });

  it('says what each date is doing', () => {
    const say = (over: Partial<RequestItem>) => itemStatus(item(over), '2027-01-10').text;
    expect(say({ state: 'accepted', date: '2027-01-11' })).toBe('Booked');
    expect(say({ state: 'accepted' })).toBe('Running today');
    expect(say({ state: 'accepted', date: '2027-01-09' })).toBe('Being confirmed');
    expect(say({ state: 'completed', date: '2027-01-09' })).toBe('Ran');
    expect(say({ state: 'pending' })).toBe('Waiting');
    expect(say({ state: 'pending', date: '2027-01-09' })).toBe('No answer');
    expect(say({ state: 'accepted', needs_review: true })).toBe('Livil is checking');
  });

  it('counts a date as run from its own day', () => {
    expect(hasRun(item({ state: 'accepted' }), '2027-01-10')).toBe(true);
    expect(hasRun(item({ state: 'accepted' }), '2027-01-09')).toBe(false);
    expect(hasRun(item({ state: 'stopped' }), '2027-01-11')).toBe(false);
    expect(hasRun(item({ state: 'accepted', needs_review: true }), '2027-01-11')).toBe(false);
  });

  it('puts every request in one tab', () => {
    expect(requestGroup(request())).toBe('waiting');
    expect(requestGroup(request({ phase: 'answered', items: [item({ state: 'accepted' })] }))).toBe('accepted');
    expect(requestGroup(request({ phase: 'answered', items: [item({ state: 'declined' })] }))).toBe('closed');
    expect(requestGroup(request({ phase: 'rejected', items: [item({ state: 'ad_rejected' })] }))).toBe('closed');
  });

  it('shows the steps up to where it stopped', () => {
    const titles = (r: SponsorshipRequest) => stepsOf(r).map(s => `${s.state} ${s.title}`);
    expect(titles(request())).toEqual([
      'done Requested',
      'now Livil review',
      'todo Artist’s answer',
      'todo All set!',
    ]);
    const cancelled = { phase: 'cancelled', items: [item({ state: 'cancelled' })] } as const;
    expect(titles(request(cancelled as never))).toEqual(['done Requested', 'fail Cancelled by you']);
    expect(titles(request({ ...(cancelled as never as object), reviewed_at: '2027-01-03T00:00:00Z' }))).toEqual([
      'done Requested',
      'done Livil review',
      'fail Cancelled by you',
    ]);
  });

  it('counts days in India', () => {
    expect(indiaDay('2027-01-02T18:29:00Z')).toBe('2027-01-02');
    expect(indiaDay('2027-01-02T18:30:00+00:00')).toBe('2027-01-03');
  });
});

describe('songs', () => {
  const song = (title: string, media_kind: 'audio' | 'video', prices: SponsorSong['prices']) =>
    ({ title, media_kind, prices, artist_name: 'Riya', artist_username: 'riya' }) as SponsorSong;
  const songs = [song('Rain', 'audio', { cover: 30000, notification: 0 }), song('Sea', 'video', { pill: 50000 })];
  const titles = (f: Partial<typeof NO_FILTER>) => filterSongs(songs, { ...NO_FILTER, ...f }).map(s => s.title);

  it('filters by name, type, ad and price', () => {
    expect(titles({})).toEqual(['Rain', 'Sea']);
    expect(searchSongs(songs, ' RIYA ').map(s => s.title)).toEqual(['Rain', 'Sea']);
    expect(searchSongs(songs, 'sea').map(s => s.title)).toEqual(['Sea']);
    expect(titles({ kind: 'audio' })).toEqual(['Rain']);
    expect(titles({ max: '0' })).toEqual(['Rain']);
  });

  it('compares the price of the chosen ad, not the cheapest one', () => {
    expect(titles({ option: 'cover', max: '0' })).toEqual([]);
    expect(lowestPrice(songs[0]!.prices)).toBe(0);
    expect(lowestPrice(songs[0]!.prices, 'cover')).toBe(30000);
  });
});

describe('booking', () => {
  const dates: SongDates = {
    prices: { cover: 30000, notification: 0 },
    may_take_turns: false,
    first_date: '2027-01-03',
    last_date: '2027-04-02',
    taken: { cover: ['2027-01-11'] },
  };

  it('picks a day, then a range, then starts again', () => {
    const one = pickDay(null, '2027-01-10');
    expect(one).toEqual({ start: '2027-01-10', end: '2027-01-10' });
    const range = pickDay(one, '2027-01-12');
    expect(range).toEqual({ start: '2027-01-10', end: '2027-01-12' });
    expect(pickDay(range, '2027-01-20')).toEqual({ start: '2027-01-20', end: '2027-01-20' });
    expect(pickDay(one, '2027-01-05')).toEqual({ start: '2027-01-05', end: '2027-01-05' });
  });

  it('never charges for a day that is taken', () => {
    const range = { start: '2027-01-10', end: '2027-01-12' };
    expect(bookingLines(dates, ['notification', 'cover', 'pill'], range)).toEqual([
      { option: 'cover', days: ['2027-01-10', '2027-01-12'], skipped: ['2027-01-11'], price: 30000, total: 60000 },
      { option: 'notification', days: ['2027-01-10', '2027-01-11', '2027-01-12'], skipped: [], price: 0, total: 0 },
    ]);
  });

  it('leaves out days past the last one that can be booked', () => {
    const [line] = bookingLines(dates, ['cover'], { start: '2027-04-02', end: '2027-04-04' });
    expect(line!.days).toEqual(['2027-04-02']);
  });
});

describe('links', () => {
  it('takes what the database takes', () => {
    for (const ok of ['https://example.com', 'https://a-b.example.co.in/offer?x=1#top', 'https://example.com?q=1']) {
      expect(isLink(ok)).toBe(true);
    }
    for (const bad of [
      '',
      'http://example.com',
      'https://localhost',
      'https://127.0.0.1',
      'https://example.com:8080',
      'https://me@example.com',
      'https://example.com/a b',
      'https://example.com/नमस्ते',
      'javascript:alert(1)',
      `https://example.com/${'a'.repeat(300)}`,
    ]) {
      expect(isLink(bad)).toBe(false);
    }
  });

  it('adds https only where there is no scheme', () => {
    expect(cleanLink(' example.com ')).toBe('https://example.com');
    expect(cleanLink('http://example.com')).toBe('http://example.com');
    expect(cleanLink('')).toBe('');
  });
});

describe('files', () => {
  const file = (name: string, type: string, size = 1000) => ({ name, type, size });

  it('goes by the type, and by the name only when there is none', () => {
    expect(fileExtension(file('a.png', 'image/jpeg'))).toBe('jpg');
    expect(fileExtension(file('a.M4A', ''))).toBe('m4a');
    expect(fileExtension(file('a.jpeg', ''))).toBe('jpg');
    expect(fileExtension(file('a.svg', 'image/svg+xml'))).toBeNull();
    expect(fileExtension(file('constructor', ''))).toBeNull();
  });

  it('refuses the wrong kind, an empty file and one that is too large', () => {
    expect(fileProblem(file('a.png', 'image/png'), 'picture')).toBeNull();
    expect(fileProblem(file('a.mp4', 'video/mp4'), 'audio')).toMatch(/MP3/);
    expect(fileProblem(file('a.png', 'image/png', 0), 'picture')).toMatch(/empty/);
    expect(fileProblem(file('a.png', 'image/png', 6 * 1024 * 1024), 'picture')).toMatch(/5 MB/);
    expect(fileProblem(file('a.mp4', 'video/mp4', 26 * 1024 * 1024), 'video')).toMatch(/25 MB/);
  });

  it('takes one to ten seconds, and a little over for the encoder', () => {
    expect([999, 1_000, 6_000, 10_500].map(isTooShort)).toEqual([true, false, false, false]);
    expect([999, 6_000, 10_500, 10_501].map(needsTrim)).toEqual([false, false, false, true]);
  });

  it('takes a larger file when it is still to be trimmed', () => {
    const long = { name: 'ad.mp4', type: 'video/mp4', size: 60 * 1024 * 1024 };
    expect(fileProblem(long, 'video')).toMatch(/25 MB/);
    expect(fileProblem(long, 'video', MAX_MB_TO_TRIM)).toBeNull();
  });

  it('writes a time with tenths', () => {
    expect([0, 9.96, 64.25, 599.99].map(clock)).toEqual(['0:00.0', '0:10.0', '1:04.3', '10:00.0']);
  });

  it('keeps the shape of a trimmed video, and never makes it larger', () => {
    expect(fitInside(3840, 2160)).toMatchObject({ width: 1920, height: 1080 });
    expect(fitInside(2160, 3840)).toMatchObject({ width: 1080, height: 1920 });
    expect(fitInside(641, 360)).toMatchObject({ width: 642, height: 360 });
  });
});

describe('company details', () => {
  it('needs everything but the website and GST number', () => {
    expect(Object.keys(companyErrors(cleanCompany(EMPTY_COMPANY)))).toEqual(['company', 'contact', 'phone']);
    const filled = { company: ' Chai Co ', website: 'chai.example', contact: 'Asha', phone: '+91 98765 43210', gst: ' ab1 ' };
    const clean = cleanCompany(filled);
    expect(clean).toMatchObject({ company: 'Chai Co', website: 'https://chai.example', gst: 'AB1' });
    expect(companyErrors(clean)).toEqual({});
    expect(companyErrors({ ...clean, website: 'https://nope' })).toHaveProperty('website');
  });
});

describe('news', () => {
  const note = (kind: string, data = {}) => ({
    id: 7,
    kind,
    request_id: 'r1',
    data,
    created_at: '2027-01-02T10:00:00Z',
    read_at: null,
  });

  it('has words for every kind a sponsor gets, and skips the artist’s', () => {
    const kinds = ['livil_rejected', 'artist_answered', 'artist_declined', 'dates_expired', 'song_removed', 'ad_stopped'];
    for (const kind of kinds) {
      expect(toSponsorNews(note(kind, { song: 'Rain' }), true)).toMatchObject({
        to: '/sponsor/requests/r1',
        unread: true,
      });
    }
    expect(toSponsorNews(note('new_request'), true)).toBeNull();
  });

  it('gives the reason', () => {
    expect(toSponsorNews(note('ad_stopped', { song: 'Rain', reason: 'Not allowed' }), false)?.text).toBe(
      'Reason: Not allowed',
    );
  });
});
