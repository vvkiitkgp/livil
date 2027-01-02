import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { monthCells, shiftMonth, today, type Day, type Month } from './calendarMonth';

export type DayInfo = {
  /** Cannot be picked: in the past, or taken. */
  disabled?: boolean;
  /** One or two words under the number, such as "1 left". */
  note?: string;
};

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const at = (day: Day) => new Date(`${day}T00:00:00Z`);
const monthName = (month: Month) =>
  at(`${month}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayName = (day: Day) =>
  at(day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/**
 * A month of days to pick from. The caller owns the month, the picked days and the rules for
 * what each day allows; this only draws them.
 */
export function Calendar({
  month,
  onMonthChange,
  selected,
  onToggle,
  infoFor,
  minMonth,
  maxMonth,
  legend,
}: {
  month: Month;
  onMonthChange: (month: Month) => void;
  selected: ReadonlySet<Day>;
  onToggle: (day: Day) => void;
  infoFor?: (day: Day) => DayInfo;
  minMonth?: Month;
  maxMonth?: Month;
  legend?: ReactNode;
}) {
  const now = today();
  return (
    <div className="d-cal">
      <div className="d-cal__head">
        <button
          type="button"
          className="d-iconbtn"
          aria-label="Previous month"
          disabled={minMonth !== undefined && month <= minMonth}
          onClick={() => onMonthChange(shiftMonth(month, -1))}
        >
          <Icon name="left" />
        </button>
        <h3 aria-live="polite">{monthName(month)}</h3>
        <button
          type="button"
          className="d-iconbtn"
          aria-label="Next month"
          disabled={maxMonth !== undefined && month >= maxMonth}
          onClick={() => onMonthChange(shiftMonth(month, 1))}
        >
          <Icon name="right" />
        </button>
      </div>
      <div className="d-cal__grid">
        {WEEKDAYS.map(w => (
          <span className="d-cal__weekday" key={w} aria-hidden="true">
            {w}
          </span>
        ))}
        {monthCells(month).map((day, i) => {
          if (!day) return <span key={`lead-${i}`} />;
          const info = infoFor?.(day) ?? {};
          return (
            <button
              key={day}
              type="button"
              className="d-day"
              aria-pressed={selected.has(day)}
              aria-current={day === now ? 'date' : undefined}
              aria-label={[dayName(day), info.note].filter(Boolean).join(', ')}
              disabled={info.disabled}
              onClick={() => onToggle(day)}
            >
              {Number(day.slice(8))}
              {info.note && <small>{info.note}</small>}
            </button>
          );
        })}
      </div>
      {legend && <div className="d-cal__legend">{legend}</div>}
    </div>
  );
}
