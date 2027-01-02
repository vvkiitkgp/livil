import { lazy, Suspense, useState } from 'react';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { hasStoredSession, useAuthState } from './auth/session';
import { Button } from './components/Button';
import { AppShell } from './components/AppShell';
import { SignIn } from './screens/SignIn';
import { ForgotPassword } from './screens/ForgotPassword';
import { ResetPassword } from './screens/ResetPassword';
import { ChooseUsername } from './screens/ChooseUsername';
import { Overview } from './screens/Overview';
import { Catalogue } from './screens/Catalogue';
import { Analytics } from './screens/Analytics';
import { TrackDetail } from './screens/TrackDetail';
import { Upload } from './screens/Upload';
import { Profile } from './screens/Profile';
import { Ops } from './screens/Ops';
import { OpsUser } from './screens/OpsUser';
import { Contact } from './screens/Contact';
import { Notifications } from './screens/Notifications';
import { lazyPage } from './artist/lazyPage';
import { LoadingRows } from './dash/parts';
import { atSponsorPages, SPONSOR_SIGN_UP_OPEN } from './sponsor/open';
import { cameToAdvertise } from './sponsor/signIn';
import type { Session } from '@supabase/supabase-js';

import { STUDIO_BASE, studioPath } from './basePath';

// Its own file, so artists never download it.
const Lt1 = lazy(() => import('./screens/Lt1').then(m => ({ default: m.Lt1 })));

// Sponsorships. Off for everyone until the `sponsorships` flag is on.
const EarnPages = lazyPage(() => import('./artist/EarnPages').then(m => m.EarnPages));

// The sponsor's side. Artists never download it.
const SponsorAuth = lazyPage(() => import('./sponsor/SponsorAuth').then(m => m.default));
const FinishSponsor = lazyPage(() => import('./sponsor/SponsorAuth').then(m => m.FinishSponsor));
const ArtistAtSponsor = lazyPage(() => import('./sponsor/SponsorAuth').then(m => m.ArtistAtSponsor));
const SponsorApp = lazyPage(() => import('./sponsor/SponsorApp').then(m => m.default));

// Livil's check of a sponsor's ad. Only the team opens it.
const AdReviewPage = lazyPage(() => import('./adReview/AdReviewPage').then(m => m.AdReviewPage));

// The shared dashboard parts in every state. `DEV` is false in a build, which drops both the
// route and the file.
const PartsPage = import.meta.env.DEV
  ? lazy(() => import('./dash/PartsPage').then(m => ({ default: m.PartsPage })))
  : null;

/**
 * Routing.
 *
 * The auth gate sits OUTSIDE the router on purpose. The four signed-out states in
 * `auth/session.ts` are states of the shell, not pages — making `needs-onboarding`
 * bookmarkable would be wrong, and the deliberately-designed failure model there (a read
 * error is its own state, neither open nor closed) is not something a route can express.
 *
 * A router at all, rather than view state, because the about page on livil-music.com has to
 * link INTO the dashboard. Once one URL must be addressable from outside, hand-rolling
 * pushState is writing a router badly. Browser back also stops being optional in a desktop
 * tool the way it is on a phone.
 *
 * NOTE: `/upload` and the rest 404 on a hard load until a `vercel.json` SPA rewrite ships.
 * That is a deploy-time concern and is on the checklist.
 */
function routerFor(session: Session) {
  return createBrowserRouter(
    [
      {
        path: '/',
        element: <AppShell session={session} />,
        children: [
          { index: true, element: <Overview /> },
          { path: 'tracks', element: <Catalogue /> },
          { path: 'tracks/:postId', element: <TrackDetail /> },
          { path: 'analytics', element: <Analytics /> },
          { path: 'upload', element: <Upload /> },
          { path: 'profile', element: <Profile /> },
          { path: 'contact', element: <Contact /> },
          { path: 'notifications', element: <Notifications /> },
          {
            path: 'earn/*',
            element: (
              <Suspense fallback={<LoadingRows />}>
                <EarnPages />
              </Suspense>
            ),
          },
          {
            path: 'sponsor/*',
            element: (
              <Suspense fallback={<LoadingRows />}>
                <ArtistAtSponsor />
              </Suspense>
            ),
          },
          // No route guard, deliberately. Access is the `is_ops()` RLS policy on `waitlist`
          // (migration 20260805000000): a non-ops visitor who finds this URL loads an empty
          // table. Guarding in the router would only hide a link, and would invite the
          // assumption that the guard is what protects the data.
          { path: 'ops', element: <Ops /> },
          // Same no-guard reasoning as `ops` above, and it holds even harder here: every
          // track on this page is already readable by any signed-in account, and the grant
          // button calls an is_ops()-gated function that raises for anyone else.
          { path: 'ops/user/:userId', element: <OpsUser /> },
          // Same reasoning again: the two functions behind it refuse anyone who is not ops.
          {
            path: 'ops/ad/:requestId',
            element: (
              <Suspense fallback={<LoadingRows />}>
                <AdReviewPage />
              </Suspense>
            ),
          },
          ...(PartsPage
            ? [
                {
                  path: '_parts',
                  element: (
                    <Suspense>
                      <PartsPage />
                    </Suspense>
                  ),
                },
              ]
            : []),
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
    // Matching half of `base: '/studio/'` in vite.config.ts. Routes stay written as `/tracks`
    // and resolve to `/studio/tracks` — change one without the other and either the app loads
    // with no styles, or every route 404s with the assets fine.
    { basename: STUDIO_BASE },
  );
}

export function App() {
  const state = useAuthState();
  const [forgot, setForgot] = useState(false);
  const [signingUp, setSigningUp] = useState(false);
  const [asArtist, setAsArtist] = useState(false);
  const [path, setPath] = useState(() => window.location.pathname);

  /**
   * `/reset` is handled BEFORE the auth gate, and that ordering is the whole point.
   *
   * Following a recovery link SIGNS YOU IN — Supabase exchanges the code and emits a
   * session. So the gate would see `signed-in` and drop the user into the dashboard with
   * their old password still set and no sign the reset never happened. Checking the path
   * first is what keeps them on the screen they came for.
   *
   * Read from `window.location` rather than the router because the router only exists once
   * signed in, and this has to work before that.
   */
  // Compared against the base-prefixed path. Vite serves under `base` in dev too, so this
  // is `/studio/reset` in both — the emailed link must match (see basePath.ts).
  if (path === studioPath('/reset')) {
    return (
      <ResetPassword
        onDone={() => {
          const home = studioPath('/');
          window.history.replaceState({}, '', home);
          setPath(home);
          setForgot(false);
        }}
      />
    );
  }

  // Before the gate as well: this page has its own LT1 sign-in, and whoever uses it may not
  // have a Livil account at all.
  if (path.replace(/\/$/, '') === studioPath('/lt1')) {
    return (
      <Suspense fallback={<main className="auth bg-stage" aria-busy="true" />}>
        <Lt1 />
      </Suspense>
    );
  }

  switch (state.status) {
    case 'loading':
      // No spinner: the session read is a synchronous localStorage hit in the common case,
      // and a flashed spinner reads worse than a beat of nothing.
      // Light when a session is stored: the light dashboard is almost certainly next, and a
      // dark frame before it reads as a flash.
      return (
        <main
          className={hasStoredSession() ? 'dash-wait' : 'auth bg-stage'}
          aria-busy="true"
        />
      );
    case 'signed-out':
      if (forgot) return <ForgotPassword onBack={() => setForgot(false)} />;
      if (SPONSOR_SIGN_UP_OPEN && atSponsorPages()) {
        return (
          <Suspense fallback={<main className="dash-wait" aria-busy="true" />}>
            <SponsorAuth onForgotPassword={() => setForgot(true)} />
          </Suspense>
        );
      }
      return (
        <SignIn
          mode={signingUp ? 'signup' : 'signin'}
          onToggleMode={() => setSigningUp(v => !v)}
          onForgotPassword={() => setForgot(true)}
        />
      );
    case 'sponsor':
      return (
        <Suspense fallback={<main className="dash-wait" aria-busy="true" />}>
          <SponsorApp key={state.session.user.id} session={state.session} account={state.account} />
        </Suspense>
      );
    case 'needs-onboarding':
      if (!asArtist && (cameToAdvertise(state.session.user) || atSponsorPages())) {
        return (
          <Suspense fallback={<main className="dash-wait" aria-busy="true" />}>
            <FinishSponsor session={state.session} onArtist={() => setAsArtist(true)} />
          </Suspense>
        );
      }
      // Signed in, but the account has never claimed a username — the state every signup
      // passes through. Previously this signed the user out and sent them to the mobile app,
      // which was correct when web signup did not exist.
      // Base-prefixed: a bare '/' would reload onto the marketing page at the apex, not
      // the dashboard the artist just finished signing up for.
      return <ChooseUsername onClaimed={() => window.location.replace(studioPath('/'))} />;
    case 'signed-in':
      return <RouterProvider router={routerFor(state.session)} />;
    case 'error':
      // The session is intact — we simply could not read the profile. Offering a retry is
      // why this is not folded into signed-out.
      return (
        <main className="auth bg-stage">
          <header className="auth__head">
            <p className="kicker">Backstage door</p>
            <h1 className="display auth__title">Can&apos;t reach Livil</h1>
            <p className="tagline">Your sign-in is fine — we couldn&apos;t load your profile.</p>
          </header>
          <section className="card">
            <Button type="button" size="lg" onClick={state.retry}>
              Try again
            </Button>
          </section>
        </main>
      );
  }
}
