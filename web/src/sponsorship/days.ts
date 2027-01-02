import type { Day } from '../dash/calendarMonth';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Today in India, which is the day every ad date is counted in. */
export function indiaToday(now = new Date()): Day {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

export function addDays(day: Day, by: number): Day {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

/** "14 Jan", with the year only when it is not this one. */
export function dayText(day: Day, thisYear = indiaToday().slice(0, 4)): string {
  const [y, m, d] = day.split('-') as [string, string, string];
  return `${Number(d)} ${MONTHS[Number(m) - 1]}${y === thisYear ? '' : ` ${y}`}`;
}

/** "14–16, 20 and 30 Jan and 2 Feb": runs of three or more days are joined. */
export function daysText(days: readonly Day[], thisYear = indiaToday().slice(0, 4)): string {
  const runs: [Day, Day][] = [];
  for (const day of [...new Set(days)].sort()) {
    const last = runs[runs.length - 1];
    if (last && addDays(last[1], 1) === day) last[1] = day;
    else runs.push([day, day]);
  }
  const spans = runs.flatMap(([from, to]): [Day, Day][] =>
    addDays(from, 1) === to ? [[from, from], [to, to]] : [[from, to]],
  );
  const parts = spans.map(([from, to], i) => {
    // The month is said once, by the last of its dates in a row.
    const next = spans[i + 1];
    const end = next && next[0].slice(0, 7) === to.slice(0, 7) ? String(Number(to.slice(8))) : dayText(to, thisYear);
    if (from === to) return end;
    return from.slice(0, 7) === to.slice(0, 7)
      ? `${Number(from.slice(8))}–${end}`
      : `${dayText(from, thisYear)} – ${end}`;
  });
  return parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
    : (parts[0] ?? '');
}
