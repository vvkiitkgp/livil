import { Suspense, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { lazyPage } from '../artist/lazyPage';
import { Avatar } from '../components/Avatar';
import { useShell } from '../components/AppShell';
import { StoreBadges } from '../components/StoreBadges';
import { DataTable } from '../dash/DataTable';
import {
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  Facts,
  LoadingRows,
  Note,
  PageHead,
  SongCell,
  StatCards,
} from '../dash/parts';
import { Icon } from '../dash/Icon';
import { useLoad } from '../dash/useLoad';
import { fetchCreatorPosts, fetchCreatorTotals, type CreatorPost } from '../data/creator';
import { formatDay, formatDuration } from '../format';

const EarnHome = lazyPage(() => import('../artist/EarnHome').then(m => m.EarnHome));

/**
 * How many tracks the upload screen published on its way here, if it sent us. Route state
 * rather than a query string: it is a one-shot announcement, not part of the address.
 */
function publishedCount(state: unknown): number {
  const n = (state as { published?: unknown } | null)?.published;
  return typeof n === 'number' && n > 0 ? Math.round(n) : 0;
}

/**
 * Home: four true numbers and the latest songs, no charts. With a young catalogue a time
 * series is a flat line near zero, and an empty chart says less than a correct number.
 */
export function Overview() {
  const { session, profile, earn } = useShell();
  const navigate = useNavigate();
  const userId = session.user.id;

  // Read once into state, then wiped off the history entry: the note has to outlive the
  // wipe, and a refresh an hour later must not re-announce an upload that is long done.
  // Replacing with the same path keeps this component mounted, so the captured count holds.
  const location = useLocation();
  const [published, setPublished] = useState(() => publishedCount(location.state));
  useEffect(() => {
    if (publishedCount(location.state) > 0) navigate('.', { replace: true, state: null });
  }, [location.state, navigate]);

  const load = useLoad(userId, async () => {
    const [totals, recent] = await Promise.all([
      fetchCreatorTotals(userId),
      fetchCreatorPosts(userId, 5),
    ]);
    return { totals, recent };
  });
  const totals = load.status === 'ready' ? load.data.totals : null;

  return (
    <div className="d-page">
      <PageHead title="Home" sub="How your music is doing on Livil.">
        <ButtonLink to="/upload" variant="primary" icon="upload">
          Upload
        </ButtonLink>
      </PageHead>

      {published > 0 && (
        <Note
          tone="good"
          role="status"
          title={published === 1 ? 'Your song is published' : `${published} songs are published`}
          action={
            <button
              type="button"
              className="d-iconbtn"
              aria-label="Dismiss"
              onClick={() => setPublished(0)}
            >
              <Icon name="close" />
            </button>
          }
        >
          Live in the Livil app now, on your profile and in your followers&apos; feeds.
        </Note>
      )}

      {earn && (
        <Suspense fallback={<LoadingRows rows={3} />}>
          <EarnHome earn={earn} />
        </Suspense>
      )}

      {load.status === 'error' ? (
        <ErrorState what="your numbers" onRetry={load.retry} />
      ) : (
        <>
          <StatCards
            stats={[
              { label: 'Plays', value: totals?.plays ?? null },
              { label: 'Songs', value: totals?.tracks ?? null },
              { label: 'Likes', value: totals?.likes ?? null },
              { label: 'Reposts', value: totals?.reposts ?? null },
            ]}
          />
          <div className="d-split">
            <div className="d-stack">
              {load.status === 'loading' ? (
                <LoadingRows />
              ) : load.data.recent.length === 0 ? (
                <Card>
                  <EmptyState
                    icon="music"
                    title="No songs yet"
                    action={
                      <ButtonLink to="/upload" variant="primary" icon="upload">
                        Upload your first song
                      </ButtonLink>
                    }
                  >
                    Upload a song and it shows here with its plays.
                  </EmptyState>
                </Card>
              ) : (
                <Card
                  title="Latest songs"
                  side={
                    <ButtonLink to="/tracks" variant="ghost">
                      See all
                    </ButtonLink>
                  }
                >
                  <LatestSongs posts={load.data.recent} />
                </Card>
              )}
            </div>

            <div className="d-stack">
              <Card>
                <div className="d-who-card">
                  <Avatar
                    url={profile?.avatarUrl ?? null}
                    name={profile?.displayName || profile?.username || ''}
                    size={56}
                  />
                  <div>
                    <h2>{profile?.displayName || profile?.username || 'Your profile'}</h2>
                    {profile && <span className="hint">@{profile.username}</span>}
                  </div>
                </div>
                <Facts items={[['Fans', profile ? profile.followers.toLocaleString() : '—']]} />
                <ButtonLink to="/profile" className="d-wide">
                  Edit profile
                </ButtonLink>
              </Card>
              {/* A standing pointer, not a prompt: it asks for nothing, so there is nothing
                  to dismiss. */}
              <Card title="Get the app">
                <p className="hint">
                  You publish here. People listen, like and comment in the app.
                </p>
                <StoreBadges />
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function LatestSongs({ posts }: { posts: CreatorPost[] }) {
  return (
    <DataTable
      label="Latest songs"
      rows={posts}
      rowKey={p => p.postId}
      rowHref={p => `/tracks/${p.postId}`}
      columns={[
        {
          key: 'title',
          title: 'Song',
          cell: p => (
            <SongCell
              title={p.title}
              coverUrl={p.coverUrl}
              to={`/tracks/${p.postId}`}
              sub={`${p.mediaKind === 'video' ? 'Video' : 'Audio'} · ${formatDuration(p.durationSeconds)}`}
            />
          ),
        },
        { key: 'date', title: 'Published', date: true, cell: p => formatDay(p.publishedAt) },
        { key: 'plays', title: 'Plays', numeric: true, cell: p => p.plays.toLocaleString() },
        { key: 'likes', title: 'Likes', numeric: true, cell: p => p.likes.toLocaleString() },
      ]}
    />
  );
}
