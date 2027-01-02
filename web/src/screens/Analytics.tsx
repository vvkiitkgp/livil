import { useMemo, useState } from 'react';
import { BarChart, type Bar } from '../components/BarChart';
import { Button } from '../components/Button';
import { DataTable } from '../dash/DataTable';
import { LineChart } from '../dash/LineChart';
import {
  Card,
  CheckField,
  EmptyState,
  ErrorState,
  LoadingRows,
  PageHead,
  Segmented,
  SongCell,
  StatCards,
} from '../dash/parts';
import { useLoad } from '../dash/useLoad';
import {
  fetchPlaysByDay,
  fetchPlaysByHour,
  fetchTopTracks,
  TOP_TRACKS_MAX,
  fillDays,
  localTimeZone,
  windowForDays,
  type DayPoint,
  type HourPoint,
  type TopTrack,
} from '../data/analytics';
import { formatDay, plural } from '../format';

const RANGES = [
  { key: '7', label: '7 days' },
  { key: '30', label: '30 days' },
  { key: '90', label: '90 days' },
  { key: '365', label: '1 year' },
] as const;
type Range = (typeof RANGES)[number]['key'];

/** The day strings are calendar dates, so noon keeps every time zone on the right one. */
const dayLabel = (day: string) => formatDay(`${day}T12:00:00`);
const hourLabel = (h: number) =>
  new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/**
 * Analytics.
 *
 * Everything here is an aggregate. There is no view anywhere that says who listened, because
 * a play is not a public act the way a like or a comment is — and building that view would
 * convert a bug we just closed into a feature.
 */
export function Analytics() {
  const [range, setRange] = useState<Range>('30');
  const [excludeSelf, setExcludeSelf] = useState(false);
  const window = useMemo(() => windowForDays(Number(range)), [range]);

  const load = useLoad(`${window.from}|${window.to}|${excludeSelf}`, async () => {
    const args = { window, excludeSelf };
    const [byDay, byHour, top] = await Promise.all([
      fetchPlaysByDay(args),
      fetchPlaysByHour(args),
      fetchTopTracks(args),
    ]);
    return { byDay, byHour, top };
  });

  const byDay = load.status === 'ready' ? load.data.byDay : null;
  const total = byDay?.reduce((s, d) => s + d.plays, 0) ?? null;
  // Daily uniques do NOT sum to a window-unique — the same person listening on two days is
  // two rows. Presented as a peak-day figure rather than a total, because a summed "unique
  // listeners" would be a number that is simply wrong.
  const peakListeners = byDay?.reduce((m, d) => Math.max(m, d.listeners), 0) ?? null;
  const bestDay = byDay?.reduce<DayPoint | null>(
    (best, d) => (best === null || d.plays > best.plays ? d : best),
    null,
  );

  return (
    <div className="d-page">
      <PageHead title="Analytics" sub="When people play your songs, and which ones they choose.">
        <Segmented label="Period" options={RANGES} value={range} onChange={setRange} />
      </PageHead>

      <CheckField
        label="Leave out my own plays"
        hint={excludeSelf ? 'Lower than the count in the app.' : 'Off: matches the count in the app.'}
        checked={excludeSelf}
        onChange={setExcludeSelf}
      />

      {load.status === 'error' ? (
        <ErrorState what="your analytics" onRetry={load.retry} />
      ) : (
        <>
          <StatCards
            stats={[
              { label: 'Plays', value: total },
              {
                label: 'Best day',
                value: byDay ? bestDay?.plays ?? 0 : null,
                sub: bestDay && bestDay.plays > 0 ? dayLabel(bestDay.day) : undefined,
              },
              { label: 'Most listeners in a day', value: peakListeners },
              {
                label: 'Songs played',
                value:
                  load.status !== 'ready'
                    ? null
                    : load.data.top.length >= TOP_TRACKS_MAX
                      ? `${TOP_TRACKS_MAX}+`
                      : load.data.top.length,
              },
            ]}
          />
          {load.status === 'loading' ? (
            <>
              <LoadingRows rows={4} />
              <LoadingRows rows={4} />
            </>
          ) : total === 0 ? (
            <Card>
              <EmptyState icon="chart" title="No plays in this period">
                Try a longer period.
              </EmptyState>
            </Card>
          ) : (
            <>
              <PlaysPerDay days={fillDays(load.data.byDay, window)} />
              <div className="d-two">
                <WhenPeopleListen hours={load.data.byHour} />
                <TopSongs top={load.data.top} />
              </div>
            </>
          )}
        </>
      )}

      <p className="hint">
        Fan growth isn&apos;t here yet, because Livil doesn&apos;t keep a daily count so far.
        Location isn&apos;t here because Livil doesn&apos;t collect it.
      </p>
    </div>
  );
}

function PlaysPerDay({ days }: { days: DayPoint[] }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card
      title="Plays per day"
      side={
        <Button variant="ghost" onClick={() => setAsTable(v => !v)}>
          {asTable ? 'Show chart' : 'Show table'}
        </Button>
      }
    >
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

function WhenPeopleListen({ hours }: { hours: HourPoint[] }) {
  const bars: Bar[] = Array.from({ length: 24 }, (_, h) => {
    const plays = hours.find(p => p.hour === h)?.plays ?? 0;
    return { label: hourLabel(h), value: plays, hint: `${hourLabel(h)}: ${plural(plays, 'play')}` };
  });
  const busiest = bars.reduce((a, b) => (b.value > a.value ? b : a));
  return (
    <Card title="When people listen" side={<span className="hint">{localTimeZone()}</span>}>
      <BarChart bars={bars} height={180} emptyLabel="No plays yet" />
      <p className="hint">
        {busiest.value > 0 && `Busiest at ${busiest.label}. `}
        Shown in your time zone, not each listener&apos;s: Livil doesn&apos;t record where people
        listen from.
      </p>
    </Card>
  );
}

function TopSongs({ top }: { top: TopTrack[] }) {
  return (
    <Card title="Top songs">
      {top.length === 0 ? (
        <EmptyState icon="music" title="Nothing here yet">
          Plays in this period rank your songs here.
        </EmptyState>
      ) : (
        <DataTable
          label="Top songs"
          rows={top}
          rowKey={t => t.postId}
          rowHref={t => `/tracks/${t.postId}`}
          columns={[
            {
              key: 'song',
              title: 'Song',
              cell: t => (
                <SongCell
                  title={t.title}
                  coverUrl={t.coverUrl}
                  to={`/tracks/${t.postId}`}
                  sub={plural(t.listeners, 'listener')}
                />
              ),
            },
            { key: 'plays', title: 'Plays', numeric: true, cell: t => t.plays.toLocaleString() },
          ]}
        />
      )}
    </Card>
  );
}
