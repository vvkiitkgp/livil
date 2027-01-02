/** What the sponsor and artist dashboards share, so an ad looks the same on both. */
import type { ReactNode } from 'react';
import { Icon } from '../dash/Icon';
import { StatCards, StatusLabel, type Stat } from '../dash/parts';
import { priceText, rupees } from './money';
import { AD_OPTIONS, optionIcon, optionName } from './options';
import { ITEM_STATUS, REQUEST_STATUS, requestStatus } from './status';
import type { AdOption, RequestItem, SponsorshipRequest } from './types';
import './sponsorship.css';

/** Icon and name: the one way to name an ad option. */
export function AdOptionName({ option }: { option: AdOption }) {
  return (
    <span className="sp-option">
      <Icon name={optionIcon(option)} size={18} />
      {optionName(option)}
    </span>
  );
}

/** Several options in one line, each once and in the usual order. */
export function AdOptionList({ options }: { options: readonly AdOption[] }) {
  return (
    <span className="sp-options">
      {AD_OPTIONS.filter(o => options.includes(o)).map(o => (
        <AdOptionName key={o} option={o} />
      ))}
    </span>
  );
}

/** An ad price. Free is a real offer, so it stands out. */
export function Price({ paise }: { paise: number }) {
  return <span className={paise === 0 ? 'sp-free' : undefined}>{priceText(paise)}</span>;
}

export function RequestStatusLabel({ request }: { request: Pick<SponsorshipRequest, 'phase' | 'items'> }) {
  const { tone, icon, text } = REQUEST_STATUS[requestStatus(request)];
  return (
    <StatusLabel tone={tone} icon={icon}>
      {text}
    </StatusLabel>
  );
}

export function ItemStatusLabel({ item }: { item: Pick<RequestItem, 'state' | 'needs_review'> }) {
  if (item.needs_review) {
    return (
      <StatusLabel tone="wait" icon="clock">
        Livil is checking
      </StatusLabel>
    );
  }
  const { tone, icon, text } = ITEM_STATUS[item.state];
  return (
    <StatusLabel tone={tone} icon={icon}>
      {text}
    </StatusLabel>
  );
}

/**
 * The wallet balance, drawn as a wallet, with plain number cards beside it. Null is still
 * loading. Never say the balance can be withdrawn: how real money is held is not decided.
 */
export function WalletStats({
  label,
  paise,
  sub,
  stats = [],
}: {
  label: string;
  paise: number | null;
  sub?: ReactNode;
  stats?: Stat[];
}) {
  return (
    <div className="d-stats sp-wallet">
      <dl className="d-stat sp-purse">
        <dt>
          <Icon name="wallet" size={18} />
          {label}
        </dt>
        <dd data-empty={paise === 0 || undefined}>
          {paise === null ? <span className="d-sk d-stat__sk" aria-label="Loading" /> : rupees(paise)}
        </dd>
        {sub && <dd className="d-stat__sub">{sub}</dd>}
      </dl>
      {stats.length > 0 && <StatCards stats={stats} />}
    </div>
  );
}
