import type { TimedItem } from '../../data/notifications';
import type { SponsorshipNotification, WalletEntry } from '../../sponsorship/types';
import { mergeFeeds, toNews } from '../feed';
import { runningBalance } from '../walletRows';

const note = (kind: string, more: Partial<SponsorshipNotification> = {}): SponsorshipNotification => ({
  id: 7,
  kind,
  request_id: 'r1',
  data: { company: 'Mango Tree', song: 'Kaapi Nights' },
  created_at: '2027-01-02T06:00:00Z',
  read_at: null,
  ...more,
});

describe('toNews', () => {
  it('links a new request to its page', () => {
    expect(toNews(note('new_request'), true)).toMatchObject({
      title: 'New request from Mango Tree',
      to: '/earn/requests/r1',
      unread: true,
    });
  });

  it('drops kinds meant for someone else', () => {
    expect(toNews(note('request_answered'), true)).toBeNull();
  });

  it('still reads well with nothing in the data', () => {
    expect(toNews(note('new_request', { data: {}, request_id: null }), false)).toMatchObject({
      title: 'New request from A sponsor',
      to: '/earn/requests',
    });
  });

  it('takes dates as a list or as a count', () => {
    const days = (dates: number | string[]) =>
      toNews(note('date_completed', { data: { dates } }), false)?.text;
    expect(days(['2027-01-01'])).toContain('1 Jan');
    expect(days(3)).toBeUndefined();
  });
});

describe('mergeFeeds', () => {
  const at = (id: string, hour: number): TimedItem =>
    ({ id, updatedAt: `2027-01-02T${String(hour).padStart(2, '0')}:00:00Z` }) as TimedItem;
  const ids = (items: TimedItem[]) => items.map(i => i.id);

  it('puts the newest first', () => {
    const a = { items: [at('a', 9), at('b', 5)], hasOlder: false };
    const b = { items: [at('c', 7)], hasOlder: false };
    expect(ids(mergeFeeds(a, b))).toEqual(['a', 'c', 'b']);
  });

  it('holds back rows older than what the other list has loaded', () => {
    const a = { items: [at('a', 9), at('b', 6)], hasOlder: true };
    const b = { items: [at('c', 7), at('d', 2)], hasOlder: false };
    expect(ids(mergeFeeds(a, b))).toEqual(['a', 'c', 'b']);
  });
});

describe('runningBalance', () => {
  const entry = (id: number, amount_paise: number) => ({ id, amount_paise }) as WalletEntry;

  it('works back from the balance, through money out as well', () => {
    const rows = runningBalance([entry(3, 30000), entry(2, -10000), entry(1, 50000)], 70000);
    expect(rows.map(r => r.after_paise)).toEqual([70000, 40000, 50000]);
  });
});
