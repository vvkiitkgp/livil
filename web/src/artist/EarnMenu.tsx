import { Link, NavLink } from 'react-router-dom';
import { Icon, type IconName } from '../dash/Icon';
import { isLocked, type EarnPage } from './rules';
import type { EarnState } from './useEarn';

const ITEMS: { page: EarnPage; icon: IconName; label: string }[] = [
  { page: 'songs', icon: 'music', label: 'Songs and prices' },
  { page: 'requests', icon: 'send', label: 'Requests' },
  { page: 'calendar', icon: 'calendar', label: 'Calendar' },
  { page: 'wallet', icon: 'wallet', label: 'Wallet' },
  { page: 'premium', icon: 'star', label: 'Premium' },
];

/** The sponsorship part of the main menu. */
export function EarnMenu({ earn }: { earn: EarnState }) {
  const { me, waiting, requests } = earn;
  return (
    <>
      <span className="d-side__title">Earn</span>
      {ITEMS.map(({ page, icon, label }) => (
        <NavLink key={page} to={`/earn/${page}`} className="d-nav" data-tour={`menu-${page}`}>
          <Icon name={icon} />
          {label}
          {me && isLocked(page, me, requests.length > 0) ? (
            <span className="d-nav__end">
              <Icon name="lock" size={16} />
              <span className="visually-hidden">Locked</span>
            </span>
          ) : page === 'requests' && waiting.length > 0 ? (
            <span className="d-nav__end d-count">
              {waiting.length}
              <span className="visually-hidden"> waiting</span>
            </span>
          ) : null}
        </NavLink>
      ))}
      {me?.eligible && (
        <Link className="d-nav" to="/earn/songs?guide=start">
          <Icon name="help" />
          How earning works
        </Link>
      )}
    </>
  );
}
