import { SponsorMark } from '../artist/parts';
import { optionsIn } from '../artist/rules';
import { DataTable, type Column } from '../dash/DataTable';
import { Card, EmptyState, ErrorState, LoadingRows, PageHead, SongCell, StatusLabel } from '../dash/parts';
import type { Load } from '../dash/useLoad';
import { formatAgo } from '../format';
import { indiaToday } from '../sponsorship/days';
import { AdOptionList, Price } from '../sponsorship/parts';
import { Link } from 'react-router-dom';
import type { AdForReview } from './api';
import { firstDate, totalOf } from './rules';
import './adReview.css';

const adPath = (ad: AdForReview) => `/ops/ad/${ad.id}`;

function FirstDate({ ad }: { ad: AdForReview }) {
  const first = firstDate(ad, indiaToday());
  if (!first) return <StatusLabel icon="clock">Dates passed</StatusLabel>;
  if (!first.urgent) return <>{first.text}</>;
  return (
    <StatusLabel tone="wait" icon="clock">
      {first.text}
    </StatusLabel>
  );
}

const COLUMNS: Column<AdForReview>[] = [
  {
    key: 'sponsor',
    title: 'Sponsor',
    cell: ad => (
      <div className="d-song">
        <SponsorMark request={ad} />
        <div>
          <Link to={adPath(ad)}>{ad.company_name}</Link>
        </div>
      </div>
    ),
  },
  {
    key: 'song',
    title: 'Song',
    cell: ad => <SongCell title={ad.song_title} coverUrl={ad.song_cover_url} sub={ad.artist_name} />,
  },
  { key: 'ads', title: 'Ads', cell: ad => <AdOptionList options={optionsIn(ad.items)} /> },
  { key: 'first', title: 'First date', date: true, cell: ad => <FirstDate ad={ad} /> },
  { key: 'total', title: 'Total', numeric: true, cell: ad => <Price paise={totalOf(ad)} /> },
  { key: 'sent', title: 'Sent', date: true, cell: ad => formatAgo(ad.created_at) },
];

/** The "Sponsor ads" tab of the ops page, which loads it for the count. Null: not on the team. */
export function AdQueue({ load }: { load: Load<AdForReview[] | null> & { retry: () => void } }) {
  return (
    <div className="d-page">
      <PageHead title="Sponsor ads" sub="Check each ad before the artist sees it. Oldest first." />
      {load.status === 'loading' ? (
        <LoadingRows />
      ) : load.status === 'error' ? (
        <ErrorState what="the ads" onRetry={load.retry} />
      ) : load.data === null ? (
        <Card>
          <EmptyState icon="lock" title="Only the Livil team can check ads">
            Sign in with a team account to see them.
          </EmptyState>
        </Card>
      ) : load.data.length === 0 ? (
        <Card>
          <EmptyState icon="check" title="No ads to check">
            New requests from sponsors show here.
          </EmptyState>
        </Card>
      ) : (
        <Card className="ar-queue">
          <DataTable label="Ads to check" columns={COLUMNS} rows={load.data} rowKey={ad => ad.id} rowHref={adPath} />
        </Card>
      )}
    </div>
  );
}
