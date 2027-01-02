import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useShell } from '../components/AppShell';
import { ButtonLink, Card, EmptyState, ErrorState, LoadingRows, PageHead } from '../dash/parts';
import { fetchArtistSongs } from './api';
import { CalendarPage } from './CalendarPage';
import { Guide, type GuideStep } from './Guide';
import { PremiumPage } from './PremiumPage';
import { RequestPage, RequestsPage } from './RequestPages';
import { isLocked, statusOf, stillNeeded, type EarnPage } from './rules';
import { SongPage, SongsPage } from './SongPages';
import type { EarnState } from './useEarn';
import { WalletPage } from './WalletPage';
import '../styles/artist.css';

/** Everything under /earn. */
export function EarnPages() {
  const { earn } = useShell();
  return <div className="d-page">{earn ? <Pages earn={earn} /> : <Waiting />}</div>;
}

/** Which features are on is not known for a moment after a reload, and may never be. */
function Waiting() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 4000);
    return () => clearTimeout(timer);
  }, []);
  return late ? <Navigate to="/" replace /> : <LoadingRows />;
}

const TITLES: Record<EarnPage, string> = {
  songs: 'Songs and prices',
  requests: 'Requests',
  calendar: 'Calendar',
  wallet: 'Wallet',
  premium: 'Premium',
};

function Pages({ earn }: { earn: EarnState }) {
  const { pathname } = useLocation();
  const { freshen, me, failed, reload } = earn;
  useEffect(freshen, [freshen, pathname]);

  if (failed) return <ErrorState what="your sponsors" onRetry={() => void reload()} />;
  if (!me) return <LoadingRows />;

  const page = (name: EarnPage, content: ReactNode) =>
    isLocked(name, me, earn.requests.length > 0) ? (
      <>
        <PageHead title={TITLES[name]} />
        <Card>
          <EmptyState
            icon="lock"
            title="This opens when you can earn"
            action={
              <ButtonLink to="/" variant="primary">
                See what you need
              </ButtonLink>
            }
          >
            {stillNeeded(me) ? `You still need ${stillNeeded(me)}.` : 'Livil has not opened it yet.'}
          </EmptyState>
        </Card>
      </>
    ) : (
      content
    );

  return (
    <>
      <Routes>
        <Route path="songs" element={page('songs', <SongsPage />)} />
        <Route path="songs/:trackId" element={page('songs', <SongPage earn={earn} />)} />
        <Route path="requests" element={page('requests', <RequestsPage earn={earn} />)} />
        <Route path="requests/:requestId" element={page('requests', <RequestPage earn={earn} />)} />
        <Route path="calendar" element={page('calendar', <CalendarPage earn={earn} />)} />
        <Route path="wallet" element={page('wallet', <WalletPage earn={earn} />)} />
        <Route path="premium" element={page('premium', <PremiumPage earn={earn} />)} />
        <Route path="*" element={<Navigate to="/earn/songs" replace />} />
      </Routes>
      {me.eligible && <Guides earn={earn} />}
    </>
  );
}

const SONGS = '/earn/songs';

/** The first-steps guide on request, and the one about answering on the very first request. */
function Guides({ earn }: { earn: EarnState }) {
  const { session } = useShell();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [steps, setSteps] = useState<readonly GuideStep[] | null>(null);
  const asked = pathname === SONGS && new URLSearchParams(search).get('guide') === 'start';
  const seenKey = `livil.earn.firstRequestGuide.${session.user.id}`;

  useEffect(() => {
    if (!asked) return;
    let cancelled = false;
    // The prices step needs a real song. Without one, the guide goes past it.
    fetchArtistSongs()
      .catch(() => [])
      .then(songs => {
        if (cancelled) return;
        // Taken off the address, so a reload does not start it again.
        navigate(SONGS, { replace: true });
        setSteps(startGuide(songs.find(s => s.can_earn)?.track_id));
      });
    return () => {
      cancelled = true;
    };
  }, [asked, navigate]);

  const open = earn.requests.find(r => pathname === `/earn/requests/${r.id}`);
  const first =
    open !== undefined &&
    statusOf(open, earn.today) === 'waiting' &&
    earn.requests.every(r => r.answered_at === null);
  useEffect(() => {
    if (!first || seen(seenKey)) return;
    remember(seenKey);
    setSteps(answerGuide(pathname));
  }, [first, pathname, seenKey]);

  const end = useCallback(() => setSteps(null), []);
  return steps && <Guide steps={steps} onEnd={end} />;
}

// Storage can be switched off in the browser. Then the guide shows once per visit at most.
const seenNow = new Set<string>();
function seen(key: string): boolean {
  try {
    return seenNow.has(key) || localStorage.getItem(key) !== null;
  } catch {
    return seenNow.has(key);
  }
}
function remember(key: string) {
  seenNow.add(key);
  try {
    localStorage.setItem(key, '1');
  } catch {
    /* shown again next visit */
  }
}

const startGuide = (trackId: string | undefined): GuideStep[] => [
  {
    path: SONGS,
    targets: ['songs'],
    title: 'Your songs are here',
    text: 'Sponsors only see songs that have a price.',
  },
  ...(trackId
    ? [
        {
          path: `${SONGS}/${trackId}`,
          targets: ['prices'],
          title: 'Set a price for one day',
          text: 'Each kind of ad has its own price. An empty box means you do not offer it. 0 means free.',
        },
      ]
    : []),
  {
    path: trackId ? `${SONGS}/${trackId}` : SONGS,
    targets: ['bell'],
    title: 'New requests show here',
    text: 'We tell you when a sponsor wants your song. You choose who to accept.',
  },
  {
    path: '/earn/wallet',
    targets: ['money'],
    title: 'See what you earned here',
    text: 'Money is added after each ad date passes, one date at a time. Taking it out is not possible yet.',
  },
];

const answerGuide = (path: string): GuideStep[] => [
  {
    path,
    targets: ['choose'],
    title: 'Your first request',
    text: 'Everything is ticked. Untick any date or ad you do not want.',
  },
  {
    path,
    targets: ['answer'],
    title: 'Accepting is final',
    text: 'You cannot undo it. What you leave out is rejected for good.',
  },
];
