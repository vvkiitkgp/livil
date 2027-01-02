import { useState, type ReactNode } from 'react';
import { Button } from '../components/Button';
import type { DayPoint } from '../data/analytics';
import { formatDay, plural } from '../format';
import { DataTable } from './DataTable';
import { LineChart } from './LineChart';
import { Card } from './parts';

/** The day strings are calendar dates, so noon keeps every time zone on the right one. */
export const dayLabel = (day: string) => formatDay(`${day}T12:00:00`);

/** A line for the eye and the same numbers as a table. */
export function PlaysPerDay({
  days,
  title = 'Plays per day',
  children,
}: {
  days: readonly DayPoint[];
  title?: string;
  /** Shown above the chart. */
  children?: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card
      title={title}
      side={
        <Button variant="ghost" onClick={() => setAsTable(v => !v)}>
          {asTable ? 'Show chart' : 'Show table'}
        </Button>
      }
    >
      {children}
      {asTable ? (
        <DataTable
          label="Plays per day"
          rows={days}
          rowKey={d => d.day}
          initialSort={{ key: 'day', ascending: false }}
          pageSize={14}
          columns={[
            {
              key: 'day',
              title: 'Date',
              date: true,
              sortValue: d => Date.parse(d.day),
              cell: d => dayLabel(d.day),
            },
            {
              key: 'plays',
              title: 'Plays',
              numeric: true,
              sortValue: d => d.plays,
              cell: d => d.plays.toLocaleString(),
            },
            {
              key: 'listeners',
              title: 'Listeners',
              numeric: true,
              sortValue: d => d.listeners,
              cell: d => d.listeners.toLocaleString(),
            },
          ]}
        />
      ) : (
        <LineChart
          label={`Plays per day, ${plural(days.reduce((s, d) => s + d.plays, 0), 'play')} in all`}
          points={days.map(d => ({
            label: dayLabel(d.day),
            value: d.plays,
            hint: `${dayLabel(d.day)}: ${plural(d.plays, 'play')}, ${plural(d.listeners, 'listener')}`,
          }))}
        />
      )}
    </Card>
  );
}
