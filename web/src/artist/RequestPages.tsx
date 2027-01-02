import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../components/Button';
import { DataTable } from '../dash/DataTable';
import { Icon } from '../dash/Icon';
import {
  ButtonLink,
  Card,
  EmptyState,
  LoadingRows,
  Note,
  PageHead,
  SearchField,
  StatusLabel,
  Tabs,
} from '../dash/parts';
import { formatDay } from '../format';
import { daysText } from '../sponsorship/days';
import { errorCode, errorText } from '../sponsorship/errors';
import { rupees } from '../sponsorship/money';
import { optionName } from '../sponsorship/options';
import { AdOptionList, AdOptionName, Price } from '../sponsorship/parts';
import type { RequestItem, SponsorshipRequest } from '../sponsorship/types';
import { AdPreview } from './AdPreview';
import { answerRequest } from './api';
import { CellStatus, Dialog, isPremium, OptionDates, PremiumDialog, RequestStatus, SponsorMark } from './parts';
import {
  answerBy,
  byOption,
  cellOf,
  groupOf,
  holdersOf,
  itemsIn,
  optionsIn,
  rivalsOf,
  STATUS,
  statusOf,
  stillNeeded,
  total,
} from './rules';
import type { EarnState } from './useEarn';
import { datesOf, dayShort, listWords } from './words';

// ── The list ────────────────────────────────────────────────────────────────

type Tab = 'waiting' | 'accepted' | 'closed' | 'all';

export function RequestsPage({ earn }: { earn: EarnState }) {
  const { requests, today } = earn;
  const [tab, setTab] = useState<Tab>('waiting');
  const [query, setQuery] = useState('');
  const group = new Map(requests.map(r => [r.id, groupOf(r, today)]));
  const inTab = (t: Tab) => (t === 'all' ? requests : requests.filter(r => group.get(r.id) === t));

  const words = query.trim().toLowerCase();
  const rows = inTab(tab).filter(
    r => !words || `${r.company_name} ${r.song_title}`.toLowerCase().includes(words),
  );
  const waitingTab = tab === 'waiting';
  const earned = (r: SponsorshipRequest) =>
    itemsIn(r, today, 'paid', 'booked', 'today', 'settling', 'checking');

  return (
    <>
      <PageHead
        title="Requests"
        sub="Sponsors who want to advertise on your songs. Livil has already checked their ads."
      />
      {requests.length === 0 ? (
        <Card>
          <EmptyState
            icon="send"
            title="No requests yet"
            action={
              <ButtonLink to="/earn/songs" variant="primary">
                Songs and prices
              </ButtonLink>
            }
          >
            When a sponsor wants one of your songs, you can answer here. Only songs with a price can
            get requests.
          </EmptyState>
        </Card>
      ) : (
        <Card>
          <Tabs
            label="Requests to show"
            value={tab}
            onChange={setTab}
            options={[
              { key: 'waiting', label: 'Waiting', count: inTab('waiting').length },
              { key: 'accepted', label: 'Accepted', count: inTab('accepted').length },
              { key: 'closed', label: 'Closed', count: inTab('closed').length },
              { key: 'all', label: 'All', count: requests.length },
            ]}
          />
          <div className="a-filters">
            <SearchField label="Search sponsor or song" value={query} onChange={setQuery} />
          </div>
          {rows.length === 0 ? (
            <EmptyState
              icon={words ? 'search' : 'send'}
              title={
                words
                  ? 'No requests match'
                  : waitingTab
                    ? 'You have answered everything'
                    : 'No requests here'
              }
            >
              {words
                ? 'Try another name.'
                : waitingTab
                  ? 'New requests from sponsors show here.'
                  : 'Requests in this group will show here.'}
            </EmptyState>
          ) : (
            <DataTable
              // The two tabs sort by different columns.
              key={waitingTab ? 'waiting' : 'rest'}
              label="Requests"
              rows={rows}
              rowKey={r => r.id}
              rowHref={r => `/earn/requests/${r.id}`}
              initialSort={
                waitingTab ? { key: 'due', ascending: true } : { key: 'dates', ascending: false }
              }
              columns={[
                {
                  key: 'sponsor',
                  title: 'Sponsor',
                  sortValue: r => r.company_name.toLowerCase(),
                  cell: r => (
                    <div className="d-song">
                      <SponsorMark request={r} />
                      <div>
                        <Link to={`/earn/requests/${r.id}`}>{r.company_name}</Link>
                        <span>Sent {formatDay(r.created_at)}</span>
                      </div>
                    </div>
                  ),
                },
                {
                  key: 'song',
                  title: 'Song',
                  sortValue: r => r.song_title.toLowerCase(),
                  cell: r => <span>{r.song_title}</span>,
                },
                { key: 'options', title: 'Ad options', cell: r => <AdOptionList options={r.items.map(i => i.option)} /> },
                {
                  key: 'dates',
                  title: 'Dates',
                  date: true,
                  sortValue: r => Date.parse(r.items.map(i => i.date).sort()[0] ?? '') || null,
                  cell: r => datesOf(r.items),
                },
                ...(waitingTab
                  ? [
                      {
                        key: 'earn',
                        title: 'You can earn',
                        numeric: true,
                        sortValue: (r: SponsorshipRequest) => total(itemsIn(r, today, 'open')),
                        cell: (r: SponsorshipRequest) => <CanEarn request={r} today={today} />,
                      },
                      {
                        key: 'due',
                        title: 'Answer by',
                        date: true,
                        sortValue: (r: SponsorshipRequest) => Date.parse(answerBy(r, today) ?? '') || null,
                        cell: (r: SponsorshipRequest) => <Due day={answerBy(r, today)} today={today} />,
                      },
                    ]
                  : [
                      {
                        key: 'money',
                        title: 'Your money',
                        numeric: true,
                        sortValue: (r: SponsorshipRequest) => total(earned(r)),
                        cell: (r: SponsorshipRequest) =>
                          earned(r).length > 0 ? (
                            <Price paise={total(earned(r))} />
                          ) : (
                            <span className="hint">None</span>
                          ),
                      },
                      {
                        key: 'status',
                        title: 'Status',
                        sortValue: (r: SponsorshipRequest) => STATUS[statusOf(r, today)].label,
                        cell: (r: SponsorshipRequest) => <RequestStatus status={statusOf(r, today)} />,
                      },
                    ]),
              ]}
            />
          )}
        </Card>
      )}
    </>
  );
}

function CanEarn({ request, today }: { request: SponsorshipRequest; today: string }) {
  const open = itemsIn(request, today, 'open');
  const locked = itemsIn(request, today, 'locked').length > 0;
  return (
    <span className="a-canearn">
      {open.length > 0 && (
        <span>
          {total(open) > 0 && 'up to '}
          <Price paise={total(open)} />
        </span>
      )}
      {locked && (
        <small>
          <Icon name="lock" size={13} /> {open.length > 0 ? 'more with premium' : 'needs premium'}
        </small>
      )}
    </span>
  );
}

function Due({ day, today }: { day: string | null; today: string }) {
  if (!day) return null;
  if (day !== today) return <>{daysText([day])}</>;
  return (
    <StatusLabel tone="wait" icon="clock">
      Today
    </StatusLabel>
  );
}

// ── One request ─────────────────────────────────────────────────────────────

const BACK = { to: '/earn/requests', label: 'Requests' };

export function RequestPage({ earn }: { earn: EarnState }) {
  const { requestId } = useParams();
  const request = earn.requests.find(r => r.id === requestId);
  const missing = !request;
  const { reload } = earn;
  const [looked, setLooked] = useState<string | undefined>();

  // A notification can arrive before the list knows its request.
  useEffect(() => {
    if (missing) void reload().then(() => setLooked(requestId));
  }, [missing, reload, requestId]);

  if (!request)
    return (
      <>
        <PageHead title="Request" back={BACK} />
        {looked === requestId ? (
          <Card>
            <EmptyState icon="search" title="This request is not here">
              The link may be wrong, or it was sent to another artist.
            </EmptyState>
          </Card>
        ) : (
          <LoadingRows />
        )}
      </>
    );
  return <Request key={request.id} request={request} earn={earn} />;
}

function Request({ request: r, earn }: { request: SponsorshipRequest; earn: EarnState }) {
  const { today, requests, me, reload } = earn;
  const status = statusOf(r, today);
  const waiting = status === 'waiting';
  const free = r.items.every(i => i.price_paise === 0);

  /** Item ids the artist unticked. Everything is ticked to begin with. */
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<'accept' | 'reject' | 'premium' | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = itemsIn(r, today, 'open');
  const locked = itemsIn(r, today, 'locked');
  const missed = itemsIn(r, today, 'missed');
  const picked = open.filter(i => !off.has(i.id));
  // Rejecting still works for someone who can no longer earn; accepting does not.
  const canAccept = me?.eligible ?? false;
  const rivals = waiting && !isPremium(me) ? rivalsOf(r, open, requests, today) : [];

  const tick = (items: readonly RequestItem[], on: boolean) =>
    setOff(prev => {
      const next = new Set(prev);
      for (const i of items) {
        if (on) next.delete(i.id);
        else next.add(i.id);
      }
      return next;
    });

  async function send(accept: readonly RequestItem[]) {
    setSending(true);
    setError(null);
    try {
      await answerRequest(r.id, accept.map(i => i.id));
      const money = total(accept);
      setDone(
        accept.length === 0
          ? 'Request rejected.'
          : money > 0
            ? `Accepted. ${rupees(money)} is coming up in your wallet.`
            : 'Accepted.',
      );
      setDialog(null);
      await reload();
    } catch (e) {
      // Whatever went wrong, the page may be out of date.
      await reload();
      if (errorCode(e) === 'slot_taken') {
        setError('Another sponsor already has one of those dates. Nothing was accepted. Check what is ticked and answer again.');
        setDialog('premium');
      } else {
        setError(errorText(e, 'artist'));
        setDialog(null);
      }
    } finally {
      setSending(false);
    }
  }

  const head = (
    <PageHead title={r.company_name} sub={`${r.song_title} · Sent ${formatDay(r.created_at)}`} back={BACK} />
  );
  // The server has the answer but it is not read back yet. There is no second one to give.
  if (done && waiting)
    return (
      <>
        {head}
        <Note tone="good" role="status">
          {done}
        </Note>
      </>
    );

  return (
    <>
      {head}
      {done && (
        <Note tone="good" role="status">
          {done}
        </Note>
      )}
      {error && (
        <Note tone="bad" role="alert">
          {error}
        </Note>
      )}
      {!waiting && (
        <Card title="Status" side={<RequestStatus status={status} />}>
          <Outcome request={r} today={today} free={free} />
        </Card>
      )}
      {waiting && missed.length > 0 && (
        <Note tone="warn" icon="clock">
          {datesOf(missed)} passed without an answer
          {total(missed) > 0 && ', so that money goes back to the sponsor'}.
        </Note>
      )}
      {waiting && answerBy(r, today) === today && (
        <Note tone="warn" icon="clock">
          Today is the last day to accept {daysText([today])}.
        </Note>
      )}
      {waiting && !canAccept && (
        <Note tone="warn" title="You cannot accept right now">
          {me && stillNeeded(me) ? `You need ${stillNeeded(me)} to earn.` : 'You cannot earn right now.'}{' '}
          You can still reject this request.
        </Note>
      )}
      {locked.length > 0 && (
        <div className="d-note a-locknote">
          <Icon name="lock" />
          <div className="d-note__text">
            <b>{describe(locked)}</b>{' '}
            {locked.length > 1 ? 'are' : 'is'} already booked
            {holdersOf(r, locked, requests).length > 0 &&
              ` by ${listWords([...new Set(holdersOf(r, locked, requests).map(h => h.company_name))])}`}
            . Accepting a second sponsor needs premium.
          </div>
          <Button variant="secondary" onClick={() => setDialog('premium')}>
            See premium
          </Button>
        </div>
      )}
      {rivals.map(x => (
        <Note key={x.request.id}>
          <Link to={`/earn/requests/${x.request.id}`}>{x.request.company_name}</Link> also wants{' '}
          {describe(x.items)}. On the free plan you can pick one of them for each date.
        </Note>
      ))}

      <div className="d-split">
        <div className="d-stack">
          <div data-tour="choose">
            <Card
              title={waiting ? 'Choose what to accept' : 'Dates and ads'}
              side={
                waiting &&
                open.length > 1 && (
                  <span className="d-row">
                    <Button variant="ghost" onClick={() => tick(open, true)}>
                      Tick all
                    </Button>
                    <Button variant="ghost" onClick={() => tick(open, false)}>
                      Clear
                    </Button>
                  </span>
                )
              }
            >
              <Grid
                request={r}
                today={today}
                off={off}
                onTick={tick}
                onLocked={() => setDialog('premium')}
              />
            </Card>
          </div>
          <AdPreview request={r} />
        </div>

        {waiting ? (
          <div className="a-sticky" data-tour="answer">
            <Card title="Your answer">
              <div className="d-stack a-answer">
                {picked.length === 0 ? (
                  <p className="hint">
                    {open.length === 0
                      ? 'Every date here needs premium.'
                      : 'Tick at least one date to accept.'}
                  </p>
                ) : (
                  <dl className="d-facts">
                    {byOption(picked).map(([option, items]) => (
                      <div key={option}>
                        <dt>
                          <AdOptionName option={option} />
                          <small>
                            {items.length} {items.length === 1 ? 'day' : 'days'} ×{' '}
                            {items[0]!.price_paise === 0 ? 'Free' : rupees(items[0]!.price_paise)}
                          </small>
                        </dt>
                        <dd>
                          <Price paise={total(items)} />
                        </dd>
                      </div>
                    ))}
                    <div className="a-total">
                      <dt>You earn</dt>
                      <dd>
                        <Price paise={total(picked)} />
                      </dd>
                    </div>
                  </dl>
                )}
                <Button
                  className="d-wide"
                  disabled={picked.length === 0 || !canAccept}
                  onClick={() => setDialog('accept')}
                >
                  {picked.length === r.items.length ? 'Accept everything' : 'Accept what is ticked'}
                </Button>
                <Button variant="secondary" className="d-wide" onClick={() => setDialog('reject')}>
                  Reject request
                </Button>
                <ul className="a-rules">
                  <li>
                    <b>You cannot undo accepting.</b>
                  </li>
                  <li>
                    You answer once. Anything you leave out is rejected for good
                    {free ? '' : ', and its money goes back to the sponsor'}.
                  </li>
                  <li>
                    {free
                      ? 'You offered this ad for free, so no money moves.'
                      : 'Each date is paid to your wallet after it passes, even if nobody plays the song.'}
                  </li>
                </ul>
              </div>
            </Card>
          </div>
        ) : (
          <Card title="Your money">
            <Money request={r} today={today} free={free} />
          </Card>
        )}
      </div>

      {dialog === 'accept' && (
        <Dialog
          title={`Accept ${r.company_name}?`}
          busy={sending}
          onClose={() => setDialog(null)}
          actions={
            <>
              <Button variant="secondary" disabled={sending} onClick={() => setDialog(null)}>
                Go back
              </Button>
              <Button busy={sending} disabled={picked.length === 0} onClick={() => void send(picked)}>
                Accept
              </Button>
            </>
          }
        >
          <div className="d-stack a-answer">
            <OptionDates items={picked} />
            <dl className="d-facts">
              <div className="a-total">
                <dt>You earn</dt>
                <dd>
                  <Price paise={total(picked)} />
                </dd>
              </div>
            </dl>
          </div>
          <LeftOut items={[...open.filter(i => off.has(i.id)), ...locked]} />
          {rivalsOf(r, rivals.length > 0 ? picked : [], requests, today).map(x => (
            <Note key={x.request.id}>
              {x.request.company_name} also wants {describe(x.items)}. After this, accepting them for
              that needs premium.
            </Note>
          ))}
          <Note tone="warn" title="You cannot undo this.">
            These dates will be booked.
          </Note>
        </Dialog>
      )}
      {dialog === 'reject' && (
        <Dialog
          title="Reject this request?"
          busy={sending}
          onClose={() => setDialog(null)}
          actions={
            <>
              <Button variant="secondary" disabled={sending} onClick={() => setDialog(null)}>
                Go back
              </Button>
              <Button variant="destructive" busy={sending} onClick={() => void send([])}>
                Reject request
              </Button>
            </>
          }
        >
          <p>
            {r.company_name} is told
            {total([...open, ...locked]) > 0 &&
              `, and ${rupees(total([...open, ...locked]))} goes back to them`}
            . You cannot undo this.
          </p>
        </Dialog>
      )}
      {dialog === 'premium' && <PremiumDialog onClose={() => setDialog(null)} />}
    </>
  );
}

/** "Rotating cover on 11–12 Jan; Notification on 12 Jan" */
export const describe = (items: readonly RequestItem[]) =>
  byOption(items)
    .map(([option, list]) => `${optionName(option)} on ${datesOf(list)}`)
    .join('; ');

/** What accepting declines for good, by name. */
function LeftOut({ items }: { items: readonly RequestItem[] }) {
  if (items.length === 0) return null;
  const money = total(items);
  return (
    <p>
      <b>Rejected for good:</b> {describe(items)}.
      {money > 0 && ` ${rupees(money)} goes back to the sponsor.`}
    </p>
  );
}

function Grid({
  request: r,
  today,
  off,
  onTick,
  onLocked,
}: {
  request: SponsorshipRequest;
  today: string;
  off: ReadonlySet<string>;
  onTick: (items: readonly RequestItem[], on: boolean) => void;
  onLocked: () => void;
}) {
  const options = optionsIn(r.items);
  const days = [...new Set(r.items.map(i => i.date))].sort();
  const openOf = new Map(
    options.map(o => [o, itemsIn(r, today, 'open').filter(i => i.option === o)]),
  );
  const allOn = (items: readonly RequestItem[]) => items.every(i => !off.has(i.id));
  const any = options.some(o => openOf.get(o)!.length > 0);

  return (
    <>
      {any && options.length > 1 && (
        // The column checkboxes live in the header, which a phone does not show.
        <div className="a-phonecols">
          {options.map(o => {
            const items = openOf.get(o)!;
            if (items.length === 0) return null;
            return (
              <Button key={o} size="sm" variant="secondary" onClick={() => onTick(items, !allOn(items))}>
                {allOn(items) ? 'Leave out' : 'Tick all'} {optionName(o).toLowerCase()}
              </Button>
            );
          })}
        </div>
      )}
      <div className="d-tablewrap">
        <table className="d-table a-grid" aria-label="Dates and ads">
          <thead>
            <tr>
              <th scope="col">Date</th>
              {options.map(o => {
                const items = openOf.get(o)!;
                return (
                  <th scope="col" key={o}>
                    {items.length > 0 ? (
                      <label className="a-colcheck">
                        <input
                          type="checkbox"
                          checked={allOn(items)}
                          onChange={e => onTick(items, e.target.checked)}
                        />
                        <AdOptionName option={o} />
                      </label>
                    ) : (
                      <AdOptionName option={o} />
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {days.map(day => (
              <tr key={day}>
                <td>
                  <b>{dayShort(day)}</b>
                  {day === today && <span className="hint"> today</span>}
                </td>
                {options.map(o => {
                  const item = r.items.find(i => i.option === o && i.date === day);
                  const cell = item && cellOf(r, item, today);
                  return (
                    <td key={o}>
                      {item && (
                        <span className="a-grid__name">
                          <AdOptionName option={o} />
                        </span>
                      )}
                      {!item || !cell ? null : cell === 'open' ? (
                        <label className="a-pick" data-on={!off.has(item.id) || undefined}>
                          <input
                            type="checkbox"
                            checked={!off.has(item.id)}
                            aria-label={`${optionName(o)}, ${dayShort(day)}`}
                            onChange={e => onTick([item], e.target.checked)}
                          />
                          <Price paise={item.price_paise} />
                        </label>
                      ) : cell === 'locked' ? (
                        <button
                          type="button"
                          className="a-lock"
                          aria-label={`${optionName(o)}, ${dayShort(day)}, needs premium`}
                          onClick={onLocked}
                        >
                          <Icon name="lock" size={16} />
                          Needs premium
                        </button>
                      ) : (
                        <CellStatus cell={cell} item={item} />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Outcome({ request: r, today, free }: { request: SponsorshipRequest; today: string; free: boolean }) {
  const kept = itemsIn(r, today, 'paid', 'booked', 'today', 'settling', 'checking');
  const back = free ? '' : ' The money went back to the sponsor.';
  switch (statusOf(r, today)) {
    case 'waiting':
      return null;
    case 'accepted':
      return <p>You accepted everything: {describe(kept)}.</p>;
    case 'part':
      return (
        <p>
          You accepted part of it: {describe(kept)}.
          {!free && ' The money for the rest went back to the sponsor.'}
        </p>
      );
    case 'rejected':
      return (
        <p>
          You rejected this request{r.answered_at && ` on ${formatDay(r.answered_at)}`}.{back}
        </p>
      );
    case 'cancelled':
      return <p>This request was cancelled before you answered. You do not need to do anything.</p>;
    case 'missed':
      return <p>All dates passed without an answer.{back}</p>;
    case 'withdrawn':
      return <p>Livil took this ad back before you answered. You do not need to do anything.{back}</p>;
    case 'removed':
      return (
        <p>
          The song was unpublished or can no longer earn. {describe(itemsIn(r, today, 'refunded'))} did
          not run.
          {!free && ' You keep the money for dates that had passed. The rest went back to the sponsor.'}
        </p>
      );
    case 'stopped':
      return (
        <p>
          Livil stopped this ad. {describe(itemsIn(r, today, 'stopped'))} did not run.
          {!free && ' You keep the money for dates that had passed. The rest went back to the sponsor.'}
        </p>
      );
  }
}

function Money({ request: r, today, free }: { request: SponsorshipRequest; today: string; free: boolean }) {
  const paid = itemsIn(r, today, 'paid');
  const soon = itemsIn(r, today, 'booked', 'today', 'settling', 'checking');
  if (paid.length + soon.length === 0) return <p className="hint">No money from this request.</p>;
  if (free) return <p className="hint">You offered this ad for free, so no money moves.</p>;
  return (
    <>
      <dl className="d-facts">
        <div>
          <dt>In your wallet</dt>
          <dd>{rupees(total(paid))}</dd>
        </div>
        <div>
          <dt>Coming up</dt>
          <dd>{rupees(total(soon))}</dd>
        </div>
        <div className="a-total">
          <dt>Total</dt>
          <dd>{rupees(total(paid) + total(soon))}</dd>
        </div>
      </dl>
      <p className="hint a-gap">
        {soon.length > 0
          ? 'Each date is paid after it passes. Accepted dates cannot be cancelled.'
          : 'All dates are settled.'}
      </p>
    </>
  );
}
