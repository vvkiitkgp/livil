import { daysText } from '../sponsorship/days';
import type { RequestItem } from '../sponsorship/types';

const at = (day: string) => new Date(`${day}T00:00:00Z`);

/** "Mon 11 Jan" */
export const dayShort = (day: string) =>
  at(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "Monday 11 January" */
export const dayLong = (day: string) =>
  at(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/** The dates of some items, each day once. */
export const datesOf = (items: readonly RequestItem[]) => daysText(items.map(i => i.date));

export const Days = ({ items }: { items: readonly RequestItem[] }) => <>{datesOf(items)}</>;

/** "a", "a and b", "a, b and c" */
export const listWords = (words: readonly string[]) =>
  words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : (words[0] ?? '');
