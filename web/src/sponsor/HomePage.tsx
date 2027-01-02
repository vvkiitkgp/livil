import { Link } from 'react-router-dom';
import { NotificationList } from '../dash/NotificationBell';
import { ButtonLink, Card, EmptyState, ErrorState, LoadingRows, PageHead } from '../dash/parts';
import { useLoad } from '../dash/useLoad';
import { dayText } from '../sponsorship/days';
import { rupees } from '../sponsorship/money';
import { AdOptionList, RequestStatusLabel, WalletStats } from '../sponsorship/parts';
import { useSponsor } from './data';
import { CoverMark } from './parts';
import { datesOf, isRunning, isWaiting, optionsOf } from './rules';

export function HomePage() {
  const { account, requests, failed, reload, today, source, news } = useSponsor();
  const money = useLoad('balance', source.balance);

  const head = (
    <PageHead
      title="Home"
      sub={`Welcome back, ${account.contact_name.split(' ')[0]}. Here is what is happening with your ads.`}
    >
      <ButtonLink to="/sponsor/songs" variant="primary" icon="search">
        Find songs
      </ButtonLink>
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
        <PageHead title="Home" />
        <Card>
          <EmptyState
            icon="star"
            title="Welcome to Livil"
            action={
              <ButtonLink to="/sponsor/songs" variant="primary">
                Find songs
              </ButtonLink>
            }
          >
            Your dashboard is open. Find a song you like, then choose your ads and dates.
          </EmptyState>
        </Card>
      </>
    );
  }

  const waiting = requests.filter(isWaiting);
  const running = requests.filter(r => r.items.some(i => isRunning(i, today)));
  const next = requests
    .flatMap(request => {
      const ahead = request.items.filter(i => i.state === 'accepted' && i.date > today);
      return [...new Set(ahead.map(i => i.date))].map(date => ({
        date,
        request,
        items: ahead.filter(i => i.date === date),
      }));
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);

  return (
    <>
      {head}
      {money.status === 'error' ? (
        <ErrorState what="your wallet" onRetry={money.retry} />
      ) : (
        <WalletStats
          label="Money available"
          paise={money.status === 'ready' ? money.data.balance_paise : null}
          sub="For booking ads"
          stats={[
            {
              label: 'Money on hold',
              value: money.status === 'ready' ? rupees(money.data.on_hold_paise) : null,
              sub: 'For requests and booked dates',
            },
            {
              label: 'Ads running today',
              value: running.reduce((n, r) => n + r.items.filter(i => isRunning(i, today)).length, 0),
              sub: running.map(r => r.song_title).join(', ') || 'None today',
            },
            { label: 'Waiting for an answer', value: waiting.length, sub: 'Requests' },
          ]}
        />
      )}
      <div className="d-two">
        <Card title="Waiting for an answer" side={<Link to="/sponsor/requests">All requests</Link>}>
          {waiting.length === 0 ? (
            <p className="hint">Nothing is waiting.</p>
          ) : (
            <ul className="a-list">
              {waiting.slice(0, 5).map(r => (
                <li key={r.id}>
                  <CoverMark url={r.song_cover_url} />
                  <div>
                    <Link to={`/sponsor/requests/${r.id}`}>{r.song_title}</Link>
                    <span>{datesOf(r.items)}</span>
                  </div>
                  <RequestStatusLabel request={r} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Next ad dates" side={<Link to="/sponsor/results">Ad results</Link>}>
          {next.length === 0 ? (
            <p className="hint">No dates booked yet.</p>
          ) : (
            <ul className="a-list">
              {next.map(({ date, request: r, items }) => (
                <li key={`${r.id}${date}`}>
                  <b className="a-date">{dayText(date)}</b>
                  <div>
                    <Link to={`/sponsor/requests/${r.id}`}>{r.song_title}</Link>
                    <span>
                      <AdOptionList options={optionsOf(items)} />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {news && news.items.length > 0 && (
        <Card flush>
          <div className="d-card__head s-flushhead">
            <h2>Latest news</h2>
            <Link to="/sponsor/notifications">All notifications</Link>
          </div>
          <NotificationList items={news.items.slice(0, 3)} />
        </Card>
      )}
    </>
  );
}
