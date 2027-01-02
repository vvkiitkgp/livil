import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../dash/Icon';
import { ButtonLink, Card, EmptyState, ErrorState, LoadingRows, StatusLabel } from '../dash/parts';
import { useLoad } from '../dash/useLoad';
import { plural } from '../format';
import { daysText } from '../sponsorship/days';
import { rupees } from '../sponsorship/money';
import { AdOptionList, Price, WalletStats } from '../sponsorship/parts';
import { fetchWallet } from '../sponsorship/rpc';
import type { SponsorshipRequest } from '../sponsorship/types';
import { fetchArtistSongs } from './api';
import { SponsorMark } from './parts';
import { answerBy, comingUp, itemsIn, total, type ArtistMe } from './rules';
import type { EarnState } from './useEarn';
import { datesOf, listWords } from './words';

/** The sponsorship part of Home. Only drawn while the feature is on. */
export function EarnHome({ earn }: { earn: EarnState }) {
  const { me, requests, failed, reload } = earn;
  if (failed) return <ErrorState what="your sponsors" onRetry={() => void reload()} />;
  if (!me) return <LoadingRows rows={3} />;
  return (
    <>
      {!me.eligible && <Checklist me={me} />}
      {me.eligible || requests.length > 0 ? <Earning earn={earn} /> : <WhatOpens />}
    </>
  );
}

function Checklist({ me }: { me: ArtistMe }) {
  const need = me.people_needed;
  const enough = need !== null && me.people >= need;
  return (
    <Card title="What you need to start earning">
      <p className="hint">Sponsors can pay to advertise on your songs once you have both of these.</p>
      <ul className="a-list">
        <li>
          <Tick done={me.verified} />
          <div>
            <b>Be a verified artist</b>
            <span>
              {me.verified
                ? 'Done. Your badge shows beside your name.'
                : 'Livil gives the badge to artists who post their own original music. Keep posting your songs.'}
            </span>
          </div>
          <StatusLabel tone={me.verified ? 'good' : 'neutral'} icon={me.verified ? 'check' : undefined}>
            {me.verified ? 'Done' : 'Not yet'}
          </StatusLabel>
        </li>
        <li>
          <Tick done={enough} />
          <div>
            <b>{need === null ? 'Have enough people' : `Have ${plural(need, 'person', 'people')}`}</b>
            <span>
              Fans and friends count. You have {me.people.toLocaleString()}
              {need === null
                ? '. Livil has not set the number yet.'
                : enough
                  ? '.'
                  : `, so ${(need - me.people).toLocaleString()} more to go.`}
            </span>
            {need !== null && !enough && (
              <div className="a-track" aria-hidden="true">
                <i style={{ width: `${(me.people / need) * 100}%` }} />
              </div>
            )}
          </div>
          {enough ? (
            <StatusLabel tone="good" icon="check">
              Done
            </StatusLabel>
          ) : need === null ? (
            <StatusLabel>Not open yet</StatusLabel>
          ) : (
            <b className="a-nowrap">
              {me.people.toLocaleString()} of {need.toLocaleString()}
            </b>
          )}
        </li>
      </ul>
    </Card>
  );
}

function Tick({ done }: { done: boolean }) {
  return (
    <span className="a-tick" data-done={done || undefined}>
      <Icon name={done ? 'check' : 'clock'} size={16} />
    </span>
  );
}

const OPENS: [IconName, string, string][] = [
  ['music', 'Set your own prices', 'For each song and each kind of ad. You can also offer an ad for free.'],
  ['send', 'Choose your sponsors', 'Accept or reject each request, date by date.'],
  ['wallet', 'See what you earned', 'Money is added to your Livil wallet after each ad date passes.'],
];

function WhatOpens() {
  return (
    <Card title="What opens then">
      <ul className="a-list">
        {OPENS.map(([icon, title, text]) => (
          <li key={title}>
            <span className="a-tick">
              <Icon name={icon} size={16} />
            </span>
            <div>
              <b>{title}</b>
              <span>{text}</span>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Earning({ earn }: { earn: EarnState }) {
  const { me, requests, waiting, today } = earn;
  // Read again when an answer or a payout changed something.
  const key = requests.map(r => `${r.id}${r.phase}${r.items.map(i => i.state).join()}`).join();
  const load = useLoad(key, async () => {
    const [songs, wallet] = await Promise.all([fetchArtistSongs(), fetchWallet(null, 1)]);
    return { songs, balance: wallet.balance_paise };
  });
  if (load.status === 'loading') return <LoadingRows rows={3} />;
  if (load.status === 'error') return <ErrorState what="your sponsors" onRetry={load.retry} />;

  const { songs, balance } = load.data;
  const open = songs.filter(s => s.can_earn && Object.keys(s.prices).length > 0);
  const unpriced = songs.filter(s => s.can_earn && Object.keys(s.prices).length === 0);

  if (requests.length === 0 && open.length === 0) {
    return (
      <Card>
        <EmptyState
          icon="star"
          title="You can earn on Livil now"
          action={
            <span className="d-row">
              <ButtonLink to="/earn/songs" variant="primary">
                Set your first price
              </ButtonLink>
              <ButtonLink to="/earn/songs?guide=start">Show me how</ButtonLink>
            </span>
          }
        >
          Set a price on a song, and sponsors can find it and send you requests.
        </EmptyState>
      </Card>
    );
  }

  const soonest = [...waiting].sort((a, b) =>
    (answerBy(a, today) ?? '').localeCompare(answerBy(b, today) ?? ''),
  );
  const running = requests.flatMap(r => itemsIn(r, today, 'today').map(() => r.song_title));
  return (
    <>
      <WalletStats
        label="In your wallet"
        paise={balance}
        sub="You cannot withdraw yet"
        stats={[
            {
              label: 'Coming up',
              value: rupees(requests.reduce((n, r) => n + total(comingUp(r, today)), 0)),
              sub: 'Accepted dates not paid yet',
            },
            {
              label: 'Waiting for your answer',
              value: waiting.length,
              sub: waiting.length === 1 ? 'Request' : 'Requests',
            },
            {
              label: 'Ads running today',
              value: running.length,
              sub: [...new Set(running)].join(', ') || 'None today',
            },
          ]}
      />
      <div className="d-two">
        <Card
          title="Waiting for your answer"
          side={
            <ButtonLink to="/earn/requests" variant="ghost">
              All requests
            </ButtonLink>
          }
        >
          {soonest.length === 0 ? (
            <p className="hint">Nothing is waiting.</p>
          ) : (
            <ul className="a-list">
              {soonest.slice(0, 4).map(r => (
                <WaitingRow key={r.id} request={r} today={today} />
              ))}
            </ul>
          )}
        </Card>
        <Card
          title="Next ad dates"
          side={
            <ButtonLink to="/earn/calendar" variant="ghost">
              Calendar
            </ButtonLink>
          }
        >
          <NextDates requests={requests} today={today} />
        </Card>
      </div>
      {me?.eligible && unpriced.length > 0 && (
        <p className="hint">
          {unpriced.length > 3
            ? `${unpriced.length} songs have`
            : `${listWords(unpriced.map(s => `“${s.title}”`))} ${unpriced.length > 1 ? 'have' : 'has'}`}{' '}
          no price, so sponsors cannot see {unpriced.length > 1 ? 'them' : 'it'}.{' '}
          <Link to={unpriced.length === 1 ? `/earn/songs/${unpriced[0]!.track_id}` : '/earn/songs'}>
            Set a price
          </Link>
        </p>
      )}
    </>
  );
}

function WaitingRow({ request: r, today }: { request: SponsorshipRequest; today: string }) {
  const due = answerBy(r, today);
  return (
    <li>
      <SponsorMark request={r} />
      <div>
        <Link to={`/earn/requests/${r.id}`}>{r.company_name}</Link>
        <span>
          {r.song_title}, {datesOf(itemsIn(r, today, 'open', 'locked'))}
        </span>
      </div>
      {due === today ? (
        <StatusLabel tone="wait" icon="clock">
          Answer today
        </StatusLabel>
      ) : (
        due && <span className="a-due">Answer by {daysText([due])}</span>
      )}
    </li>
  );
}

function NextDates({ requests, today }: { requests: readonly SponsorshipRequest[]; today: string }) {
  const next = requests
    .flatMap(r => {
      const items = itemsIn(r, today, 'booked');
      return [...new Set(items.map(i => i.date))].map(date => ({
        date,
        request: r,
        items: items.filter(i => i.date === date),
      }));
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);
  if (next.length === 0) return <p className="hint">No dates booked yet.</p>;
  return (
    <ul className="a-list">
      {next.map(n => (
        <li key={`${n.date}${n.request.id}`}>
          <b className="a-date">{daysText([n.date])}</b>
          <div>
            <Link to={`/earn/requests/${n.request.id}`}>{n.request.song_title}</Link>
            <span>
              {n.request.company_name} · <AdOptionList options={n.items.map(i => i.option)} />
            </span>
          </div>
          <span className="a-nowrap">
            <Price paise={total(n.items)} />
          </span>
        </li>
      ))}
    </ul>
  );
}
