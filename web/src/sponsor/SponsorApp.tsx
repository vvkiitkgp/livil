/** The sponsor dashboard: its own menu and pages, for a login that has no Livil profile. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  createBrowserRouter,
  Link,
  Navigate,
  NavLink,
  Outlet,
  RouterProvider,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { Guide } from '../artist/Guide';
import { useSponsorshipNews } from '../artist/useEarn';
import { signOut } from '../auth/session';
import { STUDIO_BASE } from '../basePath';
import { Logo } from '../components/Logo';
import { Icon, type IconName } from '../dash/Icon';
import { NotificationBell } from '../dash/NotificationBell';
import { ErrorState, LoadingRows, Note, PageHead } from '../dash/parts';
import { Popover } from '../dash/Popover';
import { useDashTheme } from '../dash/theme';
import { Feed } from '../screens/Notifications';
import type { SponsorAccount } from './api';
import { BookingPage } from './BookingPage';
import { CompanyPage } from './CompanyPage';
import { SponsorProvider, useSponsor, useSponsorData, type SponsorData } from './data';
import { GUIDE } from './guide';
import { HomePage } from './HomePage';
import { toSponsorNews } from './news';
import { CompanyMark } from './parts';
import { PremiumPage } from './PremiumPage';
import { RequestPage, RequestsPage } from './RequestPages';
import { ResultsPage } from './ResultsPage';
import { isLocked, isWaiting, type Page } from './rules';
import { SongPage, SongsPage } from './SongPages';
import { WalletPage } from './WalletPage';
import './sponsor.css';

const MENU: { page: Page; to: string; icon: IconName; label: string; end?: boolean }[] = [
  { page: 'home', to: '/sponsor', icon: 'home', label: 'Home', end: true },
  { page: 'songs', to: '/sponsor/songs', icon: 'music', label: 'Find songs' },
  { page: 'requests', to: '/sponsor/requests', icon: 'send', label: 'My requests' },
  { page: 'results', to: '/sponsor/results', icon: 'chart', label: 'Ad results' },
  { page: 'wallet', to: '/sponsor/wallet', icon: 'wallet', label: 'Wallet' },
  { page: 'premium', to: '/sponsor/premium', icon: 'star', label: 'Premium' },
];

const PAGES: { page: Page; path?: string; element: React.ReactNode }[] = [
  { page: 'home', element: <HomePage /> },
  { page: 'songs', path: 'songs', element: <SongsPage /> },
  { page: 'songs', path: 'songs/:trackId', element: <SongPage /> },
  { page: 'songs', path: 'songs/:trackId/book', element: <BookingPage /> },
  { page: 'requests', path: 'requests', element: <RequestsPage /> },
  { page: 'requests', path: 'requests/:requestId', element: <RequestPage /> },
  { page: 'results', path: 'results', element: <ResultsPage /> },
  { page: 'wallet', path: 'wallet', element: <WalletPage /> },
  { page: 'premium', path: 'premium', element: <PremiumPage /> },
  { page: 'notifications', path: 'notifications', element: <NotificationsPage /> },
  { page: 'company', path: 'company', element: <CompanyPage /> },
];

type Login = { session: Session; account: SponsorAccount };

export default function SponsorApp(login: Login) {
  // Made once: a new router would reset the page, and the session is renewed while someone types.
  const [router] = useState(() =>
    createBrowserRouter(
      [
        {
          path: '/sponsor',
          element: <Shell {...login} />,
          children: [
            ...PAGES.map(({ page, path, element }) => ({
              ...(path ? { path } : { index: true as const }),
              element: <Gate page={page}>{element}</Gate>,
            })),
            { path: '*', element: <Navigate to="/sponsor" replace /> },
          ],
        },
        { path: '*', element: <Navigate to="/sponsor" replace /> },
      ],
      { basename: STUDIO_BASE },
    ),
  );
  return <RouterProvider router={router} />;
}

/** Without premium, most of the pages lead to the one that explains it. */
function Gate({ page, children }: { page: Page; children: React.ReactNode }) {
  const { premium, requests, failed, stage, reload } = useSponsor();
  // Whether premium ended or never started depends on the requests.
  if (!premium && requests === null && page !== 'company') {
    return failed ? <ErrorState what="your account" onRetry={() => void reload()} /> : <LoadingRows />;
  }
  return isLocked(page, stage) ? <Navigate to="/sponsor/premium" replace /> : children;
}

function NotificationsPage() {
  const { news } = useSponsor();
  return (
    <>
      <PageHead title="Notifications" sub="Answers to your requests, and news about your ads." />
      {news ? (
        <Feed {...news} emptyText="We tell you here when an artist answers or something changes." />
      ) : (
        <LoadingRows />
      )}
    </>
  );
}

const BELL_ROWS = 6;

function Shell({ session, account: first }: Login) {
  useDashTheme();
  const userId = session.user.id;
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [guide, setGuide] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const data = useSponsorData(first, guide);
  const { account, premium, requests, stage, source, freshen } = data;
  // Someone who never had premium has no news.
  const news = useSponsorshipNews(userId, stage !== 'new', null, toSponsorNews);

  const startGuide = useCallback(() => setGuide(true), []);
  const endGuide = useCallback(() => {
    setGuide(false);
    // With nothing to open yet, this leads on to Premium.
    navigate('/sponsor', { replace: true });
  }, [navigate]);

  // Straight after signing up. Taken off the address, so a reload does not start it again.
  useEffect(() => {
    if (new URLSearchParams(search).get('guide') !== 'start') return;
    navigate(pathname, { replace: true });
    setGuide(true);
  }, [navigate, pathname, search]);

  useEffect(() => {
    setDrawerOpen(false);
    setAccountOpen(false);
    window.scrollTo(0, 0);
    freshen();
  }, [pathname, freshen]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const value = useMemo<SponsorData>(
    () => ({ ...data, userId, email: session.user.email ?? '', news, startGuide }),
    [data, userId, session.user.email, news, startGuide],
  );
  const waiting = source.demo ? 0 : (requests ?? []).filter(isWaiting).length;
  const settled = premium || requests !== null || source.demo;

  return (
    <SponsorProvider value={value}>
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
          <Link to="/sponsor" className="d-brand" aria-label="Livil for sponsors, home">
            <span className="d-brand__mark">
              <Logo size={26} />
            </span>
            <span>
              Livil
              <small>for sponsors</small>
            </span>
          </Link>
          {MENU.map(({ page, to, icon, label, end }) => (
            <NavLink key={page} to={to} end={end} className="d-nav" data-tour={`menu-${page}`}>
              <Icon name={icon} />
              {label}
              {settled && isLocked(page, stage) ? (
                <span className="d-nav__end">
                  <Icon name="lock" size={16} />
                  <span className="visually-hidden">Locked</span>
                </span>
              ) : page === 'requests' && waiting > 0 ? (
                <span className="d-nav__end d-count">
                  {waiting}
                  <span className="visually-hidden"> waiting</span>
                </span>
              ) : null}
            </NavLink>
          ))}
          <span className="d-side__gap" />
          <button
            type="button"
            className="d-nav s-navbutton"
            onClick={() => {
              setDrawerOpen(false);
              startGuide();
            }}
          >
            <Icon name="help" />
            Help and guide
          </button>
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
            {news && !source.demo && (
              <NotificationBell
                status={news.status}
                items={news.items.slice(0, BELL_ROWS)}
                unread={news.unread}
                allTo="/sponsor/notifications"
                emptyText="Answers from artists and news about your ads show here."
                onShow={news.markSeen}
                onRetry={news.refresh}
              />
            )}
            <Popover
              open={accountOpen}
              onOpenChange={setAccountOpen}
              trigger={props => (
                <button type="button" className="d-who" aria-label="Account menu" {...props}>
                  <CompanyMark name={account.company_name} path={account.logo_path} />
                  <span className="d-who__name">{account.company_name}</span>
                </button>
              )}
            >
              <Link className="d-drop__item" to="/sponsor/company" onClick={() => setAccountOpen(false)}>
                Company details
              </Link>
              <Link className="d-drop__item" to="/sponsor/premium" onClick={() => setAccountOpen(false)}>
                Premium
              </Link>
              <button type="button" className="d-drop__item" onClick={signOut}>
                Log out
              </button>
            </Popover>
          </header>
          <main className="d-body">
            {/* The guide's examples and the real pages never share anything they loaded. */}
            <div className="d-page" key={source.demo ? 'guide' : 'live'}>
              {source.demo && <Note title="These are example songs and numbers, not real ones." />}
              <Outlet />
            </div>
          </main>
        </div>
      </div>
      {guide && <Guide steps={GUIDE} onEnd={endGuide} />}
    </SponsorProvider>
  );
}
