import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAdFile } from '../artist/parts';
import { SafeLink } from '../artist/AdPreview';
import { dayShort } from '../artist/words';
import { Button } from '../components/Button';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DataTable, type Column } from '../dash/DataTable';
import type { Day } from '../dash/calendarMonth';
import { Icon } from '../dash/Icon';
import {
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  LoadingRows,
  Note,
  PageHead,
  SearchField,
  SongCell,
  Tabs,
} from '../dash/parts';
import { useLoad } from '../dash/useLoad';
import { plural } from '../format';
import { dayText } from '../sponsorship/days';
import { errorCode, errorText } from '../sponsorship/errors';
import { priceText, rupees } from '../sponsorship/money';
import { optionName } from '../sponsorship/options';
import { AdOptionList, AdOptionName, Price, RequestStatusLabel } from '../sponsorship/parts';
import { fetchRequest } from '../sponsorship/rpc';
import { REQUEST_STATUS, requestStatus } from '../sponsorship/status';
import type { SponsorshipRequest } from '../sponsorship/types';
import { AdLook } from './AdLook';
import { cancelRequest } from './api';
import { useSponsor } from './data';
import { Label, Missing } from './parts';
import {
  datesOf,
  firstDate,
  hasRun,
  indiaDay,
  isWaiting,
  itemStatus,
  moneyOf,
  optionsOf,
  requestGroup,
  stepsOf,
} from './rules';

type Tab = 'all' | 'waiting' | 'accepted' | 'closed';
const requestPath = (r: SponsorshipRequest) => `/sponsor/requests/${r.id}`;

export function RequestsPage() {
  const { requests, failed, reload, premium } = useSponsor();
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const head = (
    <PageHead title="My requests" sub="Every request you sent, and where it is now.">
      {premium && (
        <ButtonLink to="/sponsor/songs" variant="primary" icon="plus">
          New request
        </ButtonLink>
      )}
    </PageHead>
  );
  if (!requests) {
    return (
      <>
        {head}
        {failed ? <ErrorState what="your requests" onRetry={() => void reload()} /> : <LoadingRows />}
      </>
    );
  }
  if (requests.length === 0) {
    return (
      <>
        <PageHead title="My requests" />
        <Card>
          <EmptyState
            icon="send"
            title="No requests yet"
            action={
              <ButtonLink to="/sponsor/songs" variant="primary">
                Find songs
              </ButtonLink>
            }
          >
            When you book an ad, you can follow it here.
          </EmptyState>
        </Card>
      </>
    );
  }

  const inTab = (t: Tab) => (t === 'all' ? requests : requests.filter(r => requestGroup(r) === t));
  const words = query.trim().toLowerCase();
  const rows = inTab(tab).filter(
    r => !words || `${r.song_title}\n${r.artist_name}`.toLowerCase().includes(words),
  );
  return (
    <>
      {head}
      <Card>
        <Tabs
          label="Requests to show"
          value={tab}
          onChange={setTab}
          options={[
            { key: 'all', label: 'All', count: requests.length },
            { key: 'waiting', label: 'Waiting', count: inTab('waiting').length },
            { key: 'accepted', label: 'Accepted', count: inTab('accepted').length },
            { key: 'closed', label: 'Closed', count: inTab('closed').length },
          ]}
        />
        <div className="a-filters">
          <SearchField label="Search song or artist" value={query} onChange={setQuery} />
        </div>
        {rows.length === 0 ? (
          <EmptyState icon={words ? 'search' : 'send'} title={words ? 'No requests match' : 'No requests here'}>
            {words ? 'Try another name.' : 'Requests in this group will show here.'}
          </EmptyState>
        ) : (
          <DataTable
            label="Requests"
            rows={rows}
            rowKey={r => r.id}
            rowHref={requestPath}
            initialSort={{ key: 'sent', ascending: false }}
            columns={[
              {
                key: 'song',
                title: 'Song',
                sortValue: r => r.song_title.toLowerCase(),
                cell: r => (
                  <SongCell title={r.song_title} sub={r.artist_name} coverUrl={r.song_cover_url} to={requestPath(r)} />
                ),
              },
              { key: 'options', title: 'Ad options', cell: r => <AdOptionList options={optionsOf(r.items)} /> },
              {
                key: 'dates',
                title: 'Dates',
                date: true,
                sortValue: r => Date.parse(firstDate(r.items)),
                cell: r => datesOf(r.items),
              },
              {
                key: 'price',
                title: 'Price',
                numeric: true,
                sortValue: r => moneyOf(r).total,
                cell: r => <Price paise={moneyOf(r).total} />,
              },
              {
                key: 'sent',
                title: 'Sent',
                date: true,
                sortValue: r => Date.parse(r.created_at),
                cell: r => dayText(indiaDay(r.created_at)),
              },
              {
                key: 'status',
                title: 'Status',
                sortValue: r => REQUEST_STATUS[requestStatus(r)].text,
                cell: r => <RequestStatusLabel request={r} />,
              },
            ]}
          />
        )}
      </Card>
    </>
  );
}

export function RequestPage() {
  const { requestId } = useParams();
  const { requests, failed, reload } = useSponsor();
  if (!requests) {
    return failed ? <ErrorState what="this request" onRetry={() => void reload()} /> : <LoadingRows />;
  }
  const request = requests.find(r => r.id === requestId);
  if (request) return <Request key={request.id} request={request} />;
  return <NotListed key={requestId} id={requestId ?? ''} />;
}

/** Not in the list, which may be older than the request: one just sent, when the list failed to load. */
function NotListed({ id }: { id: string }) {
  const { source } = useSponsor();
  const load = useLoad(id, async () => {
    if (source.demo || !/^[0-9a-f-]{36}$/i.test(id)) return null;
    try {
      return await fetchRequest(id);
    } catch (error) {
      if (errorCode(error) === 'not_found') return null;
      throw error;
    }
  });
  if (load.status === 'loading') return <LoadingRows />;
  if (load.status === 'error') return <ErrorState what="this request" onRetry={load.retry} />;
  return load.data ? <Request request={load.data} /> : <Missing what="request" to="/sponsor/requests" />;
}

function Request({ request: r }: { request: SponsorshipRequest }) {
  const { today, premium, source, reload } = useSponsor();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const status = requestStatus(r);
  const money = moneyOf(r);
  const options = optionsOf(r.items);
  const days = [...new Set(r.items.map(i => i.date))].sort();
  const again =
    premium &&
    r.track_id !== null &&
    (['rejected_livil', 'rejected_artist', 'cancelled', 'expired'] as string[]).includes(status);

  async function cancel() {
    setBusy(true);
    setProblem(null);
    try {
      await cancelRequest(r.id);
    } catch (error) {
      setProblem(errorText(error, 'sponsor'));
    }
    // Also after a refusal: the artist may just have answered.
    await reload();
    setBusy(false);
    setAsking(false);
  }

  return (
    <>
      <PageHead
        title={source.demo ? 'Example request' : r.song_title}
        sub={`${source.demo ? `${r.song_title} by ` : ''}${r.artist_name} · Sent ${dayText(indiaDay(r.created_at))}`}
        back={{ to: '/sponsor/requests', label: 'My requests' }}
      >
        <div className="s-actions">
          {isWaiting(r) && (
            <Button variant="secondary" onClick={() => setAsking(true)}>
              Cancel request
            </Button>
          )}
          {r.items.some(i => hasRun(i, today)) && (
            <ButtonLink to="/sponsor/results" variant="primary" icon="chart">
              See ad results
            </ButtonLink>
          )}
          {again && (
            <ButtonLink to={`/sponsor/songs/${r.track_id}`} variant="primary" icon="plus">
              Start a new request
            </ButtonLink>
          )}
        </div>
      </PageHead>
      {problem && <Note tone="bad" title={problem} role="alert" />}
      <div data-tour="steps">
        <Card title="Status" side={<RequestStatusLabel request={r} />}>
          <ol className="s-steps">
            {stepsOf(r).map(s => (
              <li key={s.title} data-state={s.state} aria-current={s.state === 'now' ? 'step' : undefined}>
                <span className="s-steps__mark">
                  <Icon
                    size={14}
                    name={s.state === 'done' ? 'check' : s.state === 'now' ? 'clock' : s.state === 'fail' ? 'close' : 'right'}
                  />
                </span>
                <b>{s.title}</b>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
          <Message request={r} />
        </Card>
      </div>
      <div className="d-split">
        <Card title="Dates and ads">
          <DataTable
            label="Dates and ads"
            rows={days}
            rowKey={d => d}
            pageSize={14}
            columns={[
              { key: 'date', title: 'Date', cell: d => <b className="a-nowrap">{dayShort(d)}</b> },
              ...options.map((o): Column<Day> => ({
                key: o,
                title: optionName(o),
                cell: d => {
                  const item = r.items.find(i => i.option === o && i.date === d);
                  return item ? <Label status={itemStatus(item, today)} /> : <span className="hint">Not requested</span>;
                },
              })),
            ]}
          />
        </Card>
        <div className="d-stack">
          <Card title="Money">
            <dl className="d-facts">
              {options.map(o => {
                const items = r.items.filter(i => i.option === o);
                const price = items[0]!.price_paise;
                return (
                  <div key={o}>
                    <dt>
                      <AdOptionName option={o} />
                      <small>
                        {plural(items.length, 'day')} × {priceText(price)}
                      </small>
                    </dt>
                    <dd>
                      <Price paise={price * items.length} />
                    </dd>
                  </div>
                );
              })}
              <div className="a-total">
                <dt>Requested</dt>
                <dd>
                  <Price paise={money.total} />
                </dd>
              </div>
              {money.total > 0 && (
                <>
                  <Row label="On hold" paise={money.hold} />
                  <Row label="Paid to the artist" paise={money.paid} />
                  <Row label="Back in your wallet" paise={money.back} />
                </>
              )}
            </dl>
            {money.total > 0 && (status === 'all_set' || status === 'partly') && (
              <p className="hint">
                The artist is paid one date at a time, after each date has passed. Accepted dates
                cannot be cancelled.
              </p>
            )}
          </Card>
          <YourAd request={r} />
        </div>
      </div>
      {asking && (
        <ConfirmDialog
          title="Cancel this request?"
          body={`${money.hold > 0 ? `${rupees(money.hold)} goes back to your wallet right away. ` : ''}This cannot be undone, but you can send a new request.`}
          confirmLabel="Cancel request"
          cancelLabel="Keep it"
          destructive
          busy={busy}
          onConfirm={() => void cancel()}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}

const Row = ({ label, paise }: { label: string; paise: number }) => (
  <div>
    <dt>{label}</dt>
    <dd>{rupees(paise)}</dd>
  </div>
);

function YourAd({ request: r }: { request: SponsorshipRequest }) {
  const picture = useAdFile(r.picture_path);
  const preroll = useAdFile(r.preroll_path);
  return (
    <Card title="Your ad">
      <div className="d-stack">
        {optionsOf(r.items).map(o => (
          <div key={o}>
            <h3 className="a-adname">
              <AdOptionName option={o} />
            </h3>
            <AdLook
              option={o}
              song={{ title: r.song_title, artist: r.artist_name, coverUrl: r.song_cover_url, kind: r.song_kind }}
              company={r.company_name}
              picture={picture.url}
              preroll={preroll.url}
              message={r.message}
            />
          </div>
        ))}
        {(picture.failed || preroll.failed) && <p className="hint">One of your files could not be loaded.</p>}
        {r.link_url && (
          <div>
            <span className="hint">Link</span>
            <p className="a-anywhere">
              <SafeLink url={r.link_url} />
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

/** What the status means for them, and where the money is. */
function Message({ request: r }: { request: SponsorshipRequest }) {
  const { today } = useSponsor();
  const { total, back } = moneyOf(r);
  const artist = r.artist_name;
  const returned =
    total === 0
      ? 'This request was free, so there was no money to return.'
      : back > 0
        ? `${rupees(back)} is back in your wallet.`
        : '';
  const reason = r.reject_reason ? `Reason: ${r.reject_reason}` : '';
  const halted = r.items.filter(i => i.state === 'stopped');
  const stopped = halted.length > 0 && (
    <>
      Livil stopped {plural(halted.length, 'ad date')}. The reason is in your{' '}
      <Link to="/sponsor/notifications">notifications</Link>.
    </>
  );
  const say = (
    title: string,
    text: ReactNode = returned,
    tone?: 'good' | 'warn' | 'bad',
    icon?: 'clock' | 'close',
  ) => (
    <Note title={title} tone={tone} icon={icon}>
      {text}
    </Note>
  );
  switch (requestStatus(r)) {
    case 'review':
      return say('Livil is checking your ad.', 'After that it goes to the artist.', undefined, 'clock');
    case 'artist': {
      const late = r.items.filter(i => i.state === 'expired' || (i.state === 'pending' && i.date < today));
      return say(
        `Waiting for ${artist} to answer.`,
        late.length > 0
          ? `${datesOf(late)} passed without an answer. ${back > 0 ? returned : ''}`
          : total > 0
            ? 'If a date passes without an answer, its money comes back to your wallet.'
            : 'If a date passes without an answer, that date is closed.',
        undefined,
        'clock',
      );
    }
    case 'all_set': {
      const still = r.items.filter(i => i.state !== 'stopped');
      return say(
        `${artist} accepted everything.`,
        <>
          {optionsOf(still).map(optionName).join(', ')} on {datesOf(still)}. {stopped}
        </>,
        'good',
      );
    }
    case 'partly': {
      const yes = r.items.filter(i => i.state === 'accepted' || i.state === 'completed');
      return say(
        'Part of your request is accepted.',
        <>
          {optionsOf(yes)
            .map(o => `${optionName(o)} on ${datesOf(yes.filter(i => i.option === o))}`)
            .join('; ')}
          . {back > 0 && `${rupees(back)} for the rest is back in your wallet.`} {stopped}
        </>,
        'good',
      );
    }
    case 'rejected_livil':
      return say(
        'Livil rejected this ad.',
        <>
          {reason && <p>{reason}</p>}
          {returned} This request is closed. To try again, send a new one.
        </>,
        'bad',
      );
    case 'rejected_artist':
      return say(`${artist} rejected this request.`, returned, 'bad', 'close');
    case 'stopped':
      return say(
        'Livil stopped this ad.',
        <>
          The reason is in your <Link to="/sponsor/notifications">notifications</Link>. {total > 0 && returned}
        </>,
        'bad',
      );
    case 'cancelled':
      return say('You cancelled this request.');
    case 'expired':
      return say('The artist did not answer before the dates passed.', returned, 'warn', 'clock');
    case 'song_removed':
      return say('This song can no longer take ads.', `Dates that had not run will not run. ${returned}`, 'warn');
  }
}
