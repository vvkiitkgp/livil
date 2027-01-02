import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar } from '../dash/Calendar';
import { Icon } from '../dash/Icon';
import type { Day } from '../dash/calendarMonth';
import { Card, EmptyState, PageHead, SelectField, SongCell, ButtonLink } from '../dash/parts';
import { optionIcon, optionName } from '../sponsorship/options';
import { AdOptionName } from '../sponsorship/parts';
import type { AdOption } from '../sponsorship/types';
import { CellStatus, isPremium, PremiumDialog, songKind } from './parts';
import { cellOf, daysOf, optionsIn, songKey, type DayEntry, type DayKind } from './rules';
import type { EarnState } from './useEarn';
import { dayLong } from './words';

const KIND_WORD: Record<DayKind, string> = {
  booked: 'booked',
  waiting: 'waiting for your answer',
  done: 'finished',
};
const OPTIONS: readonly AdOption[] = ['cover', 'pill', 'notification', 'preroll'];

export function CalendarPage({ earn }: { earn: EarnState }) {
  const { requests, today } = earn;
  const [song, setSong] = useState('');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState<Day>(today);
  const panel = useRef<HTMLDivElement>(null);

  const songs = [...new Map(requests.map(r => [songKey(r), r.song_title]))].sort((a, b) =>
    a[1].localeCompare(b[1]),
  );
  const days = useMemo(
    () => daysOf(song ? requests.filter(r => songKey(r) === song) : requests, today),
    [requests, song, today],
  );
  const selected = useMemo(() => new Set([day]), [day]);

  const head = (
    <PageHead title="Calendar" sub="Every sponsor on your songs, day by day. Click a day to see it." />
  );
  if (requests.length === 0)
    return (
      <>
        {head}
        <Card>
          <EmptyState
            icon="calendar"
            title="Nothing on your calendar"
            action={
              <ButtonLink to="/earn/songs" variant="primary">
                Songs and prices
              </ButtonLink>
            }
          >
            Requests and booked dates show here.
          </EmptyState>
        </Card>
      </>
    );

  return (
    <>
      {head}
      <div className="d-split a-calsplit">
        <Card>
          <div className="a-filters">
            <SelectField
              label="Song"
              value={song}
              onChange={setSong}
              options={[
                { value: '', label: 'All songs' },
                ...songs.map(([value, label]) => ({ value, label })),
              ]}
            />
          </div>
          <Calendar
            tall
            month={month}
            onMonthChange={setMonth}
            onToday={() => {
              setMonth(today.slice(0, 7));
              setDay(today);
            }}
            now={today}
            selected={selected}
            onToggle={d => {
              setDay(d);
              // Below the calendar there, so the tap would seem to do nothing.
              if (window.matchMedia('(max-width: 1080px)').matches) {
                requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'nearest' }));
              }
            }}
            infoFor={d => {
              const entries = days.get(d);
              return entries ? { content: <Chips entries={entries} />, label: spoken(entries) } : {};
            }}
            legend={
              <>
                {(['booked', 'waiting', 'done'] as const).map(kind => (
                  <span className="a-legend" key={kind}>
                    <i className="a-chip" data-kind={kind} />
                    {kind === 'booked' ? 'Booked' : kind === 'waiting' ? 'Waiting for your answer' : 'Finished'}
                  </span>
                ))}
                <span className="a-legend__options">
                  {OPTIONS.map(o => (
                    <AdOptionName key={o} option={o} />
                  ))}
                </span>
              </>
            }
          />
        </Card>
        <div className="a-sticky" ref={panel}>
          <DayPanel day={day} entries={days.get(day) ?? []} earn={earn} />
        </div>
      </div>
    </>
  );
}

const spoken = (entries: readonly DayEntry[]) =>
  entries
    .map(
      e =>
        `${e.request.company_name} ${KIND_WORD[e.kind]}: ${optionsIn(e.items)
          .map(o => optionName(o))
          .join(', ')}`,
    )
    .join('. ');

/** Names where there is room; only the numbers on a phone. Both are hidden from screen readers. */
function Chips({ entries }: { entries: readonly DayEntry[] }) {
  const shown = entries.slice(0, entries.length > 3 ? 2 : 3);
  const count = (kind: DayKind) => entries.filter(e => e.kind === kind).length;
  return (
    <>
      <span className="a-chips" aria-hidden="true">
        {shown.map(e => (
          <span className="a-chip" data-kind={e.kind} key={`${e.request.id}${e.kind}`}>
            {optionsIn(e.items).map(o => (
              <Icon key={o} name={optionIcon(o)} size={12} />
            ))}
            <span>{e.request.company_name}</span>
          </span>
        ))}
        {entries.length > shown.length && (
          <span className="a-more">+{entries.length - shown.length} more</span>
        )}
      </span>
      <span className="a-counts" aria-hidden="true">
        {(['booked', 'done', 'waiting'] as const).map(
          kind =>
            count(kind) > 0 && (
              <span className="a-chip" data-kind={kind} key={kind}>
                {count(kind)}
              </span>
            ),
        )}
      </span>
    </>
  );
}

function DayPanel({ day, entries, earn }: { day: Day; entries: readonly DayEntry[]; earn: EarnState }) {
  const [asking, setAsking] = useState(false);
  const songs = [...new Map(entries.map(e => [songKey(e.request), e.request])).values()];
  const freePlan = !isPremium(earn.me);

  return (
    <Card title={dayLong(day)}>
      {songs.length === 0 ? (
        <p className="hint">
          {day < earn.today
            ? 'No sponsors on this day.'
            : 'No sponsors yet. This day is free to book on songs with a price.'}
        </p>
      ) : (
        songs.map(song => {
          const mine = entries.filter(e => songKey(e.request) === songKey(song));
          const all = mine.flatMap(e => e.items);
          return (
            <section className="a-daysong" key={songKey(song)}>
              <SongCell
                title={song.song_title}
                coverUrl={song.song_cover_url}
                sub={songKind(song.song_kind)}
                to={earn.me?.eligible && song.track_id ? `/earn/songs/${song.track_id}` : undefined}
              />
              {optionsIn(all).map(option => {
                const rows = mine.flatMap(e =>
                  e.items
                    .filter(i => i.option === option)
                    .map(item => ({
                      request: e.request,
                      item,
                      cell: cellOf(e.request, item, earn.today),
                    })),
                );
                const wanted = rows.filter(x => x.cell === 'open').length;
                const locked = rows.some(x => x.cell === 'locked');
                return (
                  <div className="a-slot" key={option}>
                    <h3>
                      <AdOptionName option={option} />
                    </h3>
                    {rows.map(x => (
                      <div className="a-slot__row" key={x.item.id}>
                        <Link to={`/earn/requests/${x.request.id}`}>{x.request.company_name}</Link>
                        <CellStatus cell={x.cell} item={x.item} />
                      </div>
                    ))}
                    {freePlan && (wanted > 1 || locked) && (
                      <p className="hint">
                        {locked
                          ? 'This ad already has a sponsor.'
                          : `${wanted} sponsors want this. You can take one.`}{' '}
                        <button type="button" className="a-textbtn" onClick={() => setAsking(true)}>
                          Take more with premium
                        </button>
                      </p>
                    )}
                  </div>
                );
              })}
            </section>
          );
        })
      )}
      {asking && <PremiumDialog onClose={() => setAsking(false)} />}
    </Card>
  );
}
