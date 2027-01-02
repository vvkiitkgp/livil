import { Link } from 'react-router-dom';
import { DataTable } from '../dash/DataTable';
import {
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  LoadingRows,
  Note,
  PageHead,
  StatusLabel,
} from '../dash/parts';
import { useLoad } from '../dash/useLoad';
import { formatDay } from '../format';
import { daysText } from '../sponsorship/days';
import { rupees } from '../sponsorship/money';
import { AdOptionName, WalletStats } from '../sponsorship/parts';
import { fetchWallet } from '../sponsorship/rpc';
import type { WalletEntry } from '../sponsorship/types';
import { SponsorMark } from './parts';
import { comingUp, total } from './rules';
import type { EarnState } from './useEarn';
import { runningBalance } from './walletRows';
import { datesOf } from './words';

const PAGE = 200;

/** The whole history, because "Available after" is worked out from the newest entry down. */
async function fetchAll() {
  const first = await fetchWallet(null, PAGE);
  const entries = [...first.entries];
  for (let page = first; page.entries.length === PAGE; ) {
    page = await fetchWallet(entries[entries.length - 1]!.id, PAGE);
    entries.push(...page.entries);
  }
  return { balance: first.balance_paise, entries };
}

export function WalletPage({ earn }: { earn: EarnState }) {
  const { requests, today } = earn;
  const load = useLoad('wallet', fetchAll);
  const head = (
    <PageHead title="Wallet" sub="What sponsors paid you. Money is added after each ad date passes." />
  );
  if (load.status === 'loading')
    return (
      <>
        {head}
        <LoadingRows />
      </>
    );
  if (load.status === 'error')
    return (
      <>
        {head}
        <ErrorState what="your wallet" onRetry={load.retry} />
      </>
    );

  const { balance, entries } = load.data;
  const soon = requests.filter(r => total(comingUp(r, today)) > 0);
  const earned = entries.reduce((n, e) => n + (e.reason === 'credit' ? e.amount_paise : 0), 0);

  return (
    <>
      {head}
      <div data-tour="money">
        <WalletStats
          label="In your wallet"
          paise={balance}
          sub="You cannot withdraw yet"
          stats={[
            {
              label: 'Coming up',
              value: rupees(soon.reduce((n, r) => n + total(comingUp(r, today)), 0)),
              sub: 'Accepted dates not paid yet',
            },
            { label: 'Earned so far', value: rupees(earned), sub: 'From ads that ran' },
          ]}
        />
      </div>
      <Note title="Taking money out is not possible yet">
        Livil does not have withdrawals, and we cannot say when or how they will work. This page
        only shows what was added to your wallet.
      </Note>
      {entries.length === 0 && soon.length === 0 ? (
        <Card>
          <EmptyState
            icon="wallet"
            title="No money yet"
            action={earn.me?.eligible && <ButtonLink to="/earn/songs">Songs and prices</ButtonLink>}
          >
            Money is added here after each accepted ad date passes. Ads you offer for free do not
            show here.
          </EmptyState>
        </Card>
      ) : (
        <>
          <Card title="Coming up">
            {soon.length === 0 ? (
              <p className="hint">Nothing yet. Accepted dates show here until they pass.</p>
            ) : (
              <ul className="a-list">
                {soon.map(r => (
                  <li key={r.id}>
                    <SponsorMark request={r} />
                    <div>
                      <Link to={`/earn/requests/${r.id}`}>{r.company_name}</Link>
                      <span>
                        {r.song_title}, {datesOf(comingUp(r, today))}
                      </span>
                    </div>
                    <b className="a-nowrap">{rupees(total(comingUp(r, today)))}</b>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="History">
            {entries.length === 0 ? (
              <p className="hint">Nothing here yet.</p>
            ) : (
              <History entries={entries} balance={balance} />
            )}
          </Card>
        </>
      )}
    </>
  );
}

function History({ entries, balance }: { entries: readonly WalletEntry[]; balance: number }) {
  return (
    <DataTable
      label="Wallet history"
      rows={runningBalance(entries, balance)}
      rowKey={e => String(e.id)}
      initialSort={{ key: 'date', ascending: false }}
      columns={[
        {
          key: 'date',
          title: 'Date',
          date: true,
          // Ids only go up, so this also orders entries made in the same second.
          sortValue: e => e.id,
          cell: e => formatDay(e.created_at),
        },
        {
          key: 'type',
          title: 'Type',
          cell: e =>
            e.reason === 'credit' ? (
              <StatusLabel tone="good" icon="plus">
                Earned
              </StatusLabel>
            ) : (
              <StatusLabel>{OTHER[e.reason]}</StatusLabel>
            ),
        },
        {
          key: 'details',
          title: 'Details',
          cell: e => (
            <span>
              {e.request_id && e.reason === 'credit' ? (
                <Link to={`/earn/requests/${e.request_id}`}>{e.company_name ?? 'Request'}</Link>
              ) : (
                e.company_name
              )}
              {e.song_title && `, ${e.song_title} `}
              {e.option && <AdOptionName option={e.option} />}
              {e.ad_date && ` on ${daysText([e.ad_date])}`}
            </span>
          ),
        },
        {
          key: 'amount',
          title: 'Amount',
          numeric: true,
          sortValue: e => e.amount_paise,
          cell: e => `${e.amount_paise > 0 ? '+' : ''}${rupees(e.amount_paise)}`,
        },
        {
          key: 'after',
          title: 'Balance after',
          numeric: true,
          cell: e => rupees(e.after_paise),
        },
      ]}
    />
  );
}

/** Only for someone who is also a sponsor: the wallet is one per account. */
const OTHER: Record<Exclude<WalletEntry['reason'], 'credit'>, string> = {
  top_up: 'Added',
  hold: 'Held for an ad',
  release: 'Returned',
};
