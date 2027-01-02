import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { Logo } from './Logo';
import { Avatar } from './Avatar';
import { Icon, type IconName } from '../dash/Icon';
import { NotificationBell } from '../dash/NotificationBell';
import { Popover } from '../dash/Popover';
import { useDashTheme } from '../dash/theme';
import { signOut } from '../auth/session';
import { fetchCreatorProfile, type CreatorProfile } from '../data/creator';
import { useFeature } from '../data/featureFlags';
import { useNotifications, type NotificationsState } from '../data/useNotifications';
import { EarnMenu } from '../artist/EarnMenu';
import { useEarn, useSponsorshipNews, type EarnState } from '../artist/useEarn';

export type ShellContext = {
  session: Session;
  /** Null while loading, and when the load failed: see `profileFailed`. */
  profile: CreatorProfile | null;
  profileFailed: boolean;
  /** Read the profile again, after a failure or after the artist changed it. */
  reloadProfile: () => void;
  /** Null while the feature is switched off. */
  notifications: NotificationsState | null;
  /** Sponsorships. Null while the feature is switched off. */
  earn: EarnState | null;
};

/** What the shell hands every page inside it. */
export const useShell = () => useOutletContext<ShellContext>();

const MENU: { to: string; icon: IconName; label: string; end?: boolean }[] = [
  { to: '/', icon: 'home', label: 'Home', end: true },
  { to: '/tracks', icon: 'music', label: 'Songs' },
  { to: '/upload', icon: 'upload', label: 'Upload' },
  { to: '/analytics', icon: 'chart', label: 'Analytics' },
  { to: '/profile', icon: 'user', label: 'Profile' },
];

/** How many the bell's dropdown shows; "See all" has the rest. */
const BELL_ROWS = 6;

function MenuLink({ to, icon, label, end }: (typeof MENU)[number]) {
  return (
    <NavLink to={to} end={end} className="d-nav">
      <Icon name={icon} />
      {label}
    </NavLink>
  );
}

/** The dashboard frame: menu on the left, account on the top right, the page between them. */
export function AppShell({ session }: { session: Session }) {
  useDashTheme();
  const userId = session.user.id;
  const [profile, setProfile] = useState<CreatorProfile | null>(null);
  const [profileFailed, setProfileFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [accountOpen, setAccountOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { pathname } = useLocation();
  const bellOn = useFeature('web_notifications');
  const feed = useNotifications(userId, bellOn);
  const earnOn = useFeature('sponsorships');
  const earn = useEarn(userId, earnOn);
  const notifications = useSponsorshipNews(userId, earnOn, bellOn ? feed : null);

  useEffect(() => {
    let cancelled = false;
    setProfileFailed(false);
    fetchCreatorProfile(userId)
      .then(p => {
        if (cancelled) return;
        setProfile(p);
        setProfileFailed(p === null);
      })
      .catch(() => {
        // The shell renders fine without it; the email is the fallback identity.
        if (!cancelled) setProfileFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, attempt]);

  const reloadProfile = useCallback(() => setAttempt(n => n + 1), []);

  // Any navigation closes both menus, and a new page starts at its top.
  useEffect(() => {
    setAccountOpen(false);
    setDrawerOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const name = profile?.displayName || profile?.username || session.user.email || '';
  const context: ShellContext = { session, profile, profileFailed, reloadProfile, notifications, earn };

  return (
    <div className="d-shell">
      <nav
        id="main-menu"
        className="d-side"
        data-open={drawerOpen || undefined}
        aria-label="Main menu"
        // The pathname effect misses a tap on the page already open.
        onClick={e => {
          if ((e.target as HTMLElement).closest('a')) setDrawerOpen(false);
        }}
      >
        <Link to="/" className="d-brand" aria-label="Livil for creators, home">
          <span className="d-brand__mark">
            <Logo size={26} />
          </span>
          <span>
            Livil
            <small>for creators</small>
          </span>
        </Link>
        {MENU.map(item => (
          <MenuLink key={item.to} {...item} />
        ))}
        {earn && <EarnMenu earn={earn} />}
        <span className="d-side__gap" />
        <MenuLink to="/contact" icon="mail" label="Message the team" />
      </nav>
      {drawerOpen && <div className="d-side__scrim" onClick={() => setDrawerOpen(false)} />}

      <div className="d-main">
        <header className="d-top">
          <button
            type="button"
            className="d-iconbtn d-burger"
            aria-label={drawerOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={drawerOpen}
            aria-controls="main-menu"
            onClick={() => setDrawerOpen(o => !o)}
          >
            <Icon name="menu" />
          </button>
          <span className="d-side__gap" />
          {notifications && (
            <NotificationBell
              status={notifications.status}
              items={notifications.items.slice(0, BELL_ROWS)}
              unread={notifications.unread}
              allTo="/notifications"
              emptyText={earn ? 'Requests from sponsors and news about your songs show here.' : undefined}
              onShow={notifications.markSeen}
              onRetry={notifications.refresh}
            />
          )}
          <Popover
            open={accountOpen}
            onOpenChange={setAccountOpen}
            trigger={props => (
              <button type="button" className="d-who" aria-label="Account menu" {...props}>
                <Avatar url={profile?.avatarUrl ?? null} name={name} size={32} />
                <span className="d-who__name">{name}</span>
              </button>
            )}
          >
            <div className="d-drop__who">
              <b>{name}</b>
              {profile?.username && <span>@{profile.username}</span>}
            </div>
            <Link className="d-drop__item" to="/profile" onClick={() => setAccountOpen(false)}>
              Profile
            </Link>
            <Link className="d-drop__item" to="/contact" onClick={() => setAccountOpen(false)}>
              Message the team
            </Link>
            <button type="button" className="d-drop__item" onClick={signOut}>
              Sign out
            </button>
          </Popover>
        </header>
        <main className="d-body">
          <Outlet context={context} />
        </main>
      </div>
    </div>
  );
}
