import { useState } from 'react';
import { DataTable } from '../dash/DataTable';
import {
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  LoadingRows,
  PageHead,
  SearchField,
  SongCell,
  StatCards,
  StatusLabel,
} from '../dash/parts';
import { rupees } from '../sponsorship/money';
import { AdOptionList, Price } from '../sponsorship/parts';
import { useSponsor } from './data';
import { NotYet } from './parts';
import { datesOf, firstDate, hasRun, isRunning, moneyOf, optionsOf } from './rules';

export function ResultsPage() {
  const { requests, failed, reload, today } = useSponsor();
  const [query, setQuery] = useState('');
  const head = <PageHead title="Ad results" sub="The dates your ads ran." />;
  if (!requests) {
    return (
      <>
        {head}
        {failed ? <ErrorState what="your ad results" onRetry={() => void reload()} /> : <LoadingRows />}
      </>
    );
  }
  const all = requests
    .map(r => ({ request: r, ran: r.items.filter(i => hasRun(i, today)) }))
    .filter(x => x.ran.length > 0);
  if (all.length === 0) {
    return (
      <>
        {head}
        <Card>
          <EmptyState
            icon="chart"
            title="No results yet"
            action={<ButtonLink to="/sponsor/requests">My requests</ButtonLink>}
          >
            Your ads show here from the first day they run.
          </EmptyState>
        </Card>
      </>
    );
  }
  const words = query.trim().toLowerCase();
  const rows = all.filter(
    x => !words || `${x.request.song_title}\n${x.request.artist_name}`.toLowerCase().includes(words),
  );
  const items = all.flatMap(x => x.ran);
  return (
    <>
      {head}
      <StatCards
        stats={[
          { label: 'Ad dates', value: items.length, sub: 'Each ad on each day, so far' },
          { label: 'Running today', value: items.filter(i => isRunning(i, today)).length, sub: 'Ads' },
          {
            label: 'Paid to artists',
            value: rupees(requests.reduce((n, r) => n + moneyOf(r).paid, 0)),
            sub: 'For dates that have passed',
          },
        ]}
      />
      <NotYet title="Plays and taps">
        Livil does not count how often an ad was seen, heard or tapped yet. The numbers show here
        once it does.
      </NotYet>
      <Card>
        <div className="a-filters">
          <SearchField label="Search song or artist" value={query} onChange={setQuery} />
        </div>
        {rows.length === 0 ? (
          <EmptyState icon="search" title="No results match">
            Try another song or artist name.
          </EmptyState>
        ) : (
          <DataTable
            label="Ad results"
            rows={rows}
            rowKey={x => x.request.id}
            rowHref={x => `/sponsor/requests/${x.request.id}`}
            initialSort={{ key: 'dates', ascending: false }}
            columns={[
              {
                key: 'song',
                title: 'Song',
                sortValue: x => x.request.song_title.toLowerCase(),
                cell: ({ request: r }) => (
                  <SongCell
                    title={r.song_title}
                    sub={r.artist_name}
                    coverUrl={r.song_cover_url}
                    to={`/sponsor/requests/${r.id}`}
                  />
                ),
              },
              { key: 'ads', title: 'Ads', cell: x => <AdOptionList options={optionsOf(x.ran)} /> },
              {
                key: 'dates',
                title: 'Dates run',
                date: true,
                sortValue: x => Date.parse(firstDate(x.ran)),
                cell: x => datesOf(x.ran),
              },
              {
                key: 'status',
                title: 'Status',
                cell: x =>
                  x.ran.some(i => isRunning(i, today)) ? (
                    <StatusLabel tone="info" icon="play">
                      Running today
                    </StatusLabel>
                  ) : (
                    <StatusLabel tone="good" icon="check">
                      Ran
                    </StatusLabel>
                  ),
              },
              {
                key: 'price',
                title: 'Price',
                numeric: true,
                sortValue: x => moneyOf({ items: x.ran }).total,
                cell: x => <Price paise={moneyOf({ items: x.ran }).total} />,
              },
            ]}
          />
        )}
      </Card>
    </>
  );
}
