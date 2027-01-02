import { useState } from 'react';
import { Link } from 'react-router-dom';
import { runningBalance } from '../artist/walletRows';
import { Button } from '../components/Button';
import { DataTable } from '../dash/DataTable';
import { Card, EmptyState, ErrorState, LoadingRows, Note, PageHead, Tabs } from '../dash/parts';
import { useLoad } from '../dash/useLoad';
import { dayText } from '../sponsorship/days';
import { rupees } from '../sponsorship/money';
import { AdOptionName, WalletStats } from '../sponsorship/parts';
import type { Status } from '../sponsorship/status';
import type { Wallet, WalletReason } from '../sponsorship/types';
import { useSponsor } from './data';
import { CoverMark, Label } from './parts';
import { indiaDay, isWaiting, moneyOf } from './rules';

const TYPES: Record<WalletReason, Status> = {
  top_up: { tone: 'good', icon: 'plus', text: 'Added' },
  hold: { tone: 'wait', icon: 'clock', text: 'Put on hold' },
  release: { tone: 'info', icon: 'left', text: 'Returned' },
  // Only if this login is ever paid for a song, which a sponsor cannot be today.
  credit: { tone: 'good', icon: 'plus', text: 'Earned' },
};

export function WalletPage() {
  const { source, requests } = useSponsor();
  const wallet = useLoad('wallet', source.wallet);
  const list = requests ?? [];
  const held = list.filter(r => moneyOf(r).hold > 0);
  return (
    <>
      <PageHead title="Wallet" sub="The money you book ads with.">
        <div className="s-actions">
          <Button variant="secondary" disabled>
            Withdraw
          </Button>
          <Button disabled>Add money</Button>
        </div>
      </PageHead>
      <Note title="Payments are not open yet">
        You cannot add money or take it out for now, and we cannot say yet how taking money out will
        work. Ads that an artist offers for free can be booked today.
      </Note>
      {wallet.status === 'loading' && <LoadingRows />}
      {wallet.status === 'error' && <ErrorState what="your wallet" onRetry={wallet.retry} />}
      {wallet.status === 'ready' && (
        <>
          <div data-tour="money">
            <WalletStats
              label="Available"
              paise={wallet.data.balance_paise}
              sub="For booking ads"
              stats={[
                {
                  label: 'On hold',
                  value: rupees(wallet.data.on_hold_paise),
                  sub: 'For requests and booked dates',
                },
                {
                  label: 'Paid to artists',
                  value: requests ? rupees(list.reduce((n, r) => n + moneyOf(r).paid, 0)) : null,
                  sub: 'For dates that have passed',
                },
              ]}
            />
          </div>
          {held.length > 0 && (
            <Card title="What the money on hold is for">
              <ul className="a-list">
                {held.map(r => (
                  <li key={r.id}>
                    <CoverMark url={r.song_cover_url} />
                    <div>
                      <Link to={`/sponsor/requests/${r.id}`}>{r.song_title}</Link>
                      <span>
                        {isWaiting(r)
                          ? 'Waiting for an answer'
                          : 'Booked dates, paid to the artist one by one'}
                      </span>
                    </div>
                    <b className="a-nowrap">{rupees(moneyOf(r).hold)}</b>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <History wallet={wallet.data} />
        </>
      )}
    </>
  );
}

type Tab = 'all' | 'top_up' | 'hold' | 'release';

function History({ wallet }: { wallet: Wallet }) {
  const [tab, setTab] = useState<Tab>('all');
  const entries = runningBalance(wallet.entries, wallet.balance_paise);
  const rows = tab === 'all' ? entries : entries.filter(e => e.reason === tab);
  return (
    <Card title="History">
      {entries.length === 0 ? (
        <EmptyState icon="wallet" title="Nothing here yet">
          Every change to your wallet shows here. Free ads never move money.
        </EmptyState>
      ) : (
        <div className="d-stack">
          <Tabs
            label="History to show"
            value={tab}
            onChange={setTab}
            options={[
              { key: 'all', label: 'All history' },
              { key: 'top_up', label: 'Added' },
              { key: 'hold', label: 'Put on hold' },
              { key: 'release', label: 'Returned' },
            ]}
          />
          {rows.length === 0 ? (
            <p className="hint">Nothing in this group yet.</p>
          ) : (
            <DataTable
              label="Wallet history"
              rows={rows}
              rowKey={e => String(e.id)}
              initialSort={{ key: 'date', ascending: false }}
              columns={[
                {
                  key: 'date',
                  title: 'Date',
                  date: true,
                  // Ids only go up, so this also orders entries made in the same second.
                  sortValue: e => e.id,
                  cell: e => dayText(indiaDay(e.created_at)),
                },
                { key: 'type', title: 'Type', cell: e => <Label status={TYPES[e.reason]} /> },
                {
                  key: 'details',
                  title: 'Details',
                  cell: e => (
                    <span>
                      {e.request_id ? (
                        <Link to={`/sponsor/requests/${e.request_id}`}>{e.song_title ?? 'Request'}</Link>
                      ) : e.reason === 'top_up' ? (
                        'Money added'
                      ) : (
                        e.song_title
                      )}{' '}
                      {e.option && <AdOptionName option={e.option} />}
                      {e.ad_date && ` on ${dayText(e.ad_date)}`}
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
                  title: 'Available after',
                  numeric: true,
                  cell: e => rupees(e.after_paise),
                },
              ]}
            />
          )}
        </div>
      )}
    </Card>
  );
}
