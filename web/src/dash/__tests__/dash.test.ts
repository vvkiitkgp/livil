import { formatDay, plural } from '../../format';
import { monthCells, shiftMonth, today } from '../calendarMonth';
import { axisTicks } from '../chartScale';
import { sortRows } from '../sortRows';

describe('sortRows', () => {
  const rows = [{ n: 2 }, { n: null }, { n: 10 }, { n: 0 }];
  const sorted = (ascending: boolean) => sortRows(rows, r => r.n, ascending).map(r => r.n);

  it('puts unknown values last in both directions, and keeps zero as a real value', () => {
    expect(sorted(true)).toEqual([0, 2, 10, null]);
    expect(sorted(false)).toEqual([10, 2, 0, null]);
  });

  it('does not change the list it was given', () => {
    sorted(true);
    expect(rows.map(r => r.n)).toEqual([2, null, 10, 0]);
  });

  it('orders words alphabetically', () => {
    expect(sortRows(['b', 'a', 'c'], s => s, false)).toEqual(['c', 'b', 'a']);
  });
});

describe('calendar', () => {
  it('starts weeks on Monday', () => {
    // 1 January 2027 is a Friday, 1 February 2027 a Monday, 1 August 2027 a Sunday.
    expect(monthCells('2027-01').indexOf('2027-01-01')).toBe(4);
    expect(monthCells('2027-02')[0]).toBe('2027-02-01');
    expect(monthCells('2027-08').indexOf('2027-08-01')).toBe(6);
  });

  it('knows leap years', () => {
    expect(monthCells('2028-02').filter(Boolean)).toHaveLength(29);
    expect(monthCells('2027-02').filter(Boolean)).toHaveLength(28);
  });

  it('moves across a year end', () => {
    expect(shiftMonth('2027-12', 1)).toBe('2028-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
  });

  it('uses the local date for today', () => {
    expect(today(new Date(2027, 0, 5, 0, 1))).toBe('2027-01-05');
    expect(today(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
  });
});

describe('axisTicks', () => {
  it.each([0, 1, 2, 3, 7, 10, 99, 148, 1001, 54321])('covers a peak of %i in whole steps', peak => {
    const ticks = axisTicks(peak);
    expect(ticks[0]).toBe(0);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(Math.max(1, peak));
    expect(ticks.every(Number.isInteger)).toBe(true);
    expect(ticks.length).toBeLessThanOrEqual(5);
  });
});

describe('format', () => {
  it('shows the year only when it is not this one', () => {
    const now = new Date(2027, 5, 1);
    expect(formatDay(new Date(2027, 2, 4).toISOString(), now)).not.toContain('2027');
    expect(formatDay(new Date(2026, 2, 4).toISOString(), now)).toContain('2026');
    expect(formatDay('not a date', now)).toBe('—');
  });

  it('counts one as singular', () => {
    expect(plural(1, 'song')).toBe('1 song');
    expect(plural(0, 'song')).toBe('0 songs');
  });
});
