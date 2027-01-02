import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useShell } from '../components/AppShell';
import { DataTable, type Column } from '../dash/DataTable';
import {
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  LoadingRows,
  Note,
  PageHead,
  SearchField,
  SongCell,
  StatusLabel,
  Tabs,
} from '../dash/parts';
import { useLoad } from '../dash/useLoad';
import {
  fetchCreatorPosts,
  attachSearchOpens,
  deleteBlockedTrack,
  fetchMyBlockedTracks,
  type BlockedTrack,
  type CreatorPost,
} from '../data/creator';
import {
  dismissRemoval,
  fetchMyRemovals,
  removalBody,
  removalHeadline,
  type PostRemoval,
} from '@shared/services/postRemovals';
import { supabase } from '../supabase';
import { bitrateKbps, formatBitrate, formatBytes, formatDay, formatDuration } from '../format';

type Filter = 'all' | 'audio' | 'video';

const number = (
  key: 'plays' | 'searchOpens' | 'likes' | 'comments' | 'reposts',
  title: string,
): Column<CreatorPost> => ({
  key,
  title,
  numeric: true,
  sortValue: p => p[key],
  cell: p => p[key].toLocaleString(),
});

const COLUMNS: Column<CreatorPost>[] = [
  {
    key: 'title',
    title: 'Song',
    sortValue: p => p.title.toLowerCase(),
    cell: p => (
      <SongCell
        title={p.title}
        coverUrl={p.coverUrl}
        to={`/tracks/${p.postId}`}
        sub={`${p.mediaKind === 'video' ? 'Video' : 'Audio'} · ${formatDuration(p.durationSeconds)}`}
      />
    ),
  },
  {
    key: 'publishedAt',
    title: 'Published',
    date: true,
    sortValue: p => Date.parse(p.publishedAt),
    cell: p => formatDay(p.publishedAt),
  },
  number('plays', 'Plays'),
  // Distinct PEOPLE who found this through search, not opens. One listener finding the same
  // song five times is one person who wanted it.
  number('searchOpens', 'Searches'),
  number('likes', 'Likes'),
  number('comments', 'Comments'),
  number('reposts', 'Reposts'),
  {
    key: 'sizeBytes',
    title: 'File',
    numeric: true,
    sortValue: p => p.sizeBytes,
    cell: p => (
      <span className="d-two-lines">
        {formatBytes(p.sizeBytes)}
        {p.sizeBytes && p.durationSeconds ? (
          <small>{formatBitrate(bitrateKbps(p.sizeBytes, p.durationSeconds))}</small>
        ) : null}
      </span>
    ),
  },
];

/**
 * Every song the artist has uploaded, as a table: the question asked here is "how did each
 * one do", and comparing numbers wants columns.
 */
export function Catalogue() {
  const { session } = useShell();
  const userId = session.user.id;
  const load = useLoad(userId, () => fetchCreatorPosts(userId, 200));
  const loaded = load.status === 'ready' ? load.data : null;

  // Second pass: the table renders on the songs, and the search column fills in a moment
  // later. Blocking the whole page on it would be slower to show something nobody waits for.
  const [withOpens, setWithOpens] = useState<CreatorPost[] | null>(null);
  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    void attachSearchOpens(loaded).then(next => {
      if (!cancelled) setWithOpens(next);
    });
    return () => {
      cancelled = true;
    };
  }, [loaded]);
  const posts = withOpens ?? loaded;

  // Removed posts do not appear above: a takedown DELETES the post, so this page, which
  // reads posts, simply stops seeing it. These two lists are what keep the track from
  // vanishing with no explanation. Neither blocks the page: both resolve to [] on failure.
  const [removals, setRemovals] = useState<PostRemoval[]>([]);
  const [blocked, setBlocked] = useState<BlockedTrack[]>([]);
  useEffect(() => {
    let cancelled = false;
    void fetchMyRemovals(supabase).then(r => {
      if (!cancelled) setRemovals(r);
    });
    void fetchMyBlockedTracks(supabase, userId).then(b => {
      if (!cancelled) setBlocked(b);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  /** The blocked song the creator has asked to delete, while they confirm it. */
  const [confirmDelete, setConfirmDelete] = useState<BlockedTrack | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);

  const q = query.trim().toLowerCase();
  const rows = (posts ?? []).filter(
    p => (filter === 'all' || p.mediaKind === filter) && p.title.toLowerCase().includes(q),
  );
  // REPOSTS ONLY. A removed repost has no track of yours to list, so it needs a notice of its
  // own. A removed UPLOAD does have one: it is in `blocked`.
  const removedReposts = removals.filter(r => r.kind === 'repost');

  return (
    <div className="d-page">
      <PageHead title="Songs" sub="Everything you have uploaded, and how each one is doing.">
        <ButtonLink to="/upload" variant="primary" icon="upload">
          Upload
        </ButtonLink>
      </PageHead>

      {removedReposts.map(r => (
        <Note
          key={r.id}
          tone="warn"
          title={`${removalHeadline(r)}${r.trackTitle ? `: “${r.trackTitle}”` : ''}`}
          action={
            <Button
              variant="ghost"
              onClick={() => {
                // Dismisses the NOTICE. The post is already gone and the moderation ledger is
                // untouched: nobody clears a strike by tidying up here.
                void dismissRemoval(supabase, r.id).then(ok => {
                  if (ok) setRemovals(list => list.filter(x => x.id !== r.id));
                });
              }}
            >
              Delete notice
            </Button>
          }
        >
          {r.reason && <p>{r.reason}</p>}
          <p>{removalBody(r)}</p>
          {r.caption && <p>Your caption: “{r.caption}”</p>}
        </Note>
      ))}

      {/* Above the table and never filtered away: somebody whose upload was removed is
          looking for it. Shown even when it is the only upload they ever made, or the page
          would say "No songs yet" about a song that was taken down. */}
      {blocked.map(b => (
        <Note
          key={b.trackId}
          tone="bad"
          title={
            <>
              {b.title}{' '}
              <StatusLabel tone="bad" icon="close">
                Blocked
              </StatusLabel>
            </>
          }
          action={
            <Button variant="destructive" onClick={() => setConfirmDelete(b)}>
              Delete permanently
            </Button>
          }
        >
          <p>{b.reason ?? 'No reason was recorded.'}</p>
          <p>
            Hidden from everyone but you, and it cannot be played. Blocked on{' '}
            {formatDay(b.takenDownAt)}.
          </p>
        </Note>
      ))}
      {deleteFailed && (
        <Note tone="bad" role="alert">
          We couldn&apos;t delete that song. Nothing was removed, so try again.
        </Note>
      )}

      {load.status === 'error' ? (
        <ErrorState what="your songs" onRetry={load.retry} />
      ) : posts === null ? (
        <LoadingRows rows={6} />
      ) : posts.length === 0 ? (
        blocked.length === 0 && (
          <Card>
            <EmptyState
              icon="music"
              title="No songs yet"
              action={
                <ButtonLink to="/upload" variant="primary" icon="upload">
                  Upload a song
                </ButtonLink>
              }
            >
              Your songs show here once you publish them.
            </EmptyState>
          </Card>
        )
      ) : (
        <Card>
          <div className="d-toolbar">
            <Tabs
              label="Show"
              value={filter}
              onChange={setFilter}
              options={[
                { key: 'all', label: 'All', count: posts.length },
                { key: 'audio', label: 'Audio' },
                { key: 'video', label: 'Video' },
              ]}
            />
            <SearchField label="Search your songs" value={query} onChange={setQuery} />
          </div>
          {rows.length === 0 ? (
            <EmptyState
              icon="search"
              title="No songs match"
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery('');
                    setFilter('all');
                  }}
                >
                  Show all songs
                </Button>
              }
            >
              Try another word or show all songs.
            </EmptyState>
          ) : (
            <DataTable
              label="Your songs"
              columns={COLUMNS}
              rows={rows}
              rowKey={p => p.postId}
              rowHref={p => `/tracks/${p.postId}`}
              initialSort={{ key: 'publishedAt', ascending: false }}
            />
          )}
        </Card>
      )}

      {/* `window.confirm` is banned here for the same reason `Alert.alert` is banned in
          the app — see ConfirmDialog's header. This one is destructive and irreversible,
          so it says what survives as well as what goes. */}
      {confirmDelete && (
        <ConfirmDialog
          title={`Delete “${confirmDelete.title}” permanently?`}
          body="This cannot be undone. It does not lift the block, and the record of why the song was taken down is kept separately."
          confirmLabel="Delete permanently"
          destructive
          busy={deleting}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const target = confirmDelete;
            setDeleting(true);
            setDeleteFailed(false);
            // Permitted since the strike moved to the moderation ledger: deleting the
            // track can no longer erase the record of why it went.
            void deleteBlockedTrack(supabase, target.trackId)
              .then(() => setBlocked(list => list.filter(x => x.trackId !== target.trackId)))
              .catch(() => setDeleteFailed(true))
              .finally(() => {
                setDeleting(false);
                setConfirmDelete(null);
              });
          }}
        />
      )}
    </div>
  );
}
