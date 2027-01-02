/** `YYYY-MM-DD`. Plain strings, so no time zone can move a date to the day before. */
export type Day = string;
/** `YYYY-MM`. */
export type Month = string;

const pad = (n: number) => String(n).padStart(2, '0');

/** The days of a month, led by nulls for the weekdays before the 1st. Weeks start on Monday. */
export function monthCells(month: Month): (Day | null)[] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, i) => `${month}-${pad(i + 1)}`),
  ];
}

export function shiftMonth(month: Month, by: number): Month {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

/** Today where the viewer is, not in UTC. */
export function today(now = new Date()): Day {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
