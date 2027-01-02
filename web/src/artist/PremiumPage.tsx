import { Fragment, type ReactNode } from 'react';
import { Icon } from '../dash/Icon';
import { ButtonLink, Card, Note, PageHead, StatusLabel } from '../dash/parts';
import { formatDay, plural } from '../format';
import { rupees } from '../sponsorship/money';
import { isPremium } from './parts';
import { itemsIn } from './rules';
import type { EarnState } from './useEarn';

const EXAMPLE = 30000;

export function PremiumPage({ earn }: { earn: EarnState }) {
  const premium = isPremium(earn.me);
  const locked = earn.waiting.reduce((n, r) => n + itemsIn(r, earn.today, 'locked').length, 0);
  return (
    <>
      <PageHead
        title="Premium"
        sub={
          premium
            ? 'You can accept more than one sponsor for the same ad and day.'
            : 'Earning on Livil is free. Premium lets you take more than one sponsor for the same ad and day.'
        }
      />
      {premium ? (
        <Card
          title="Your plan"
          side={
            <StatusLabel tone="good" icon="check">
              Active
            </StatusLabel>
          }
        >
          <p>Premium is on until {formatDay(earn.me!.premium_until!)}.</p>
        </Card>
      ) : (
        <>
          {locked > 0 && (
            <div className="d-note a-locknote">
              <Icon name="lock" />
              <div className="d-note__text">
                {plural(locked, 'requested ad date')} {locked > 1 ? 'are' : 'is'} waiting that you can
                only accept with premium.
              </div>
              <ButtonLink to="/earn/requests">See requests</ButtonLink>
            </div>
          )}
          <Note
            title="Premium is not on sale yet"
            action={<ButtonLink to="/contact">Message the team</ButtonLink>}
          >
            There is no price and no way to pay for now. If you want it, write to us.
          </Note>
        </>
      )}
      <Card title="What changes with premium">
        <div className="d-tablewrap a-scroll">
          <table className="a-compare">
            <thead>
              <tr>
                <td />
                <th scope="col">Free</th>
                <th scope="col">Premium</th>
              </tr>
            </thead>
            <tbody>
              <Row title="Set prices and earn" free={<Yes />} paid={<Yes />} />
              <Row title="Accept or reject requests" free={<Yes />} paid={<Yes />} />
              <Row
                title="Sponsors on the same ad, song and day"
                free="One"
                paid={<b>As many as you accept</b>}
              />
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="An example">
        <p className="hint">One ad on one day, at {rupees(EXAMPLE)}. Three sponsors want it.</p>
        <div className="a-bars">
          {([['Free', 1], ['Premium', 3]] as const).map(([name, n]) => (
            <Fragment key={name}>
              <span>{name}</span>
              <div className="a-bars__blocks" aria-hidden="true">
                {Array.from({ length: n }, (_, i) => (
                  <i key={i}>{rupees(EXAMPLE)}</i>
                ))}
              </div>
              <b>{rupees(EXAMPLE * n)}</b>
            </Fragment>
          ))}
        </div>
        <p className="hint">Their ads take turns on your song.</p>
      </Card>
    </>
  );
}

const Yes = () => (
  <span className="a-yes">
    <Icon name="check" size={16} />
    <span className="visually-hidden">Yes</span>
  </span>
);

function Row({ title, free, paid }: { title: string; free: ReactNode; paid: ReactNode }) {
  return (
    <tr>
      <th scope="row">{title}</th>
      <td>{free}</td>
      <td>{paid}</td>
    </tr>
  );
}
