import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  updateTrackImage,
  updateTrackLyrics,
  updateTrackMetadata,
} from '@shared/services/editTrack';
import { useShell } from '../components/AppShell';
import { Button } from '../components/Button';
import { TextField } from '../components/TextField';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CoverCropper } from '../components/CoverCropper';
import { LyricsPanel } from '../components/LyricsPanel';
import { TagField } from '../components/TagField';
import { uploadTrackImage } from '../upload/images';
import { PostPreview } from '../components/PostPreview';
import {
  fetchPostDetail,
  unpublishPost,
  type PostDetail,
} from '../data/creator';
import {
  bitrateKbps,
  formatBitrate,
  formatBytes,
  formatDay,
  formatDuration,
} from '../format';
import {
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  Facts,
  LoadingRows,
  Note,
  PageHead,
  StatCards,
} from '../dash/parts';
import { unpublishWarning } from '../artist/unpublishWarning';

type PostState = PostDetail | null | 'missing' | 'failed';
const isLoaded = (post: PostState): post is PostDetail =>
  post !== null && typeof post === 'object';

/** Apply a change to whatever is loaded now: two saves can overlap. */
const patched =
  (change: Partial<PostDetail>) =>
  (current: PostState): PostState =>
    isLoaded(current) ? { ...current, ...change } : current;

const BACK = { to: '/tracks', label: 'Songs' };

/**
 * One post: how it looks, how it did, and the two things worth changing after publishing.
 *
 * Editing metadata after the fact is the highest-value thing a desktop tool adds over the
 * phone — mobile has no edit-track screen at all — and it is cheap, because title and
 * description are plain columns.
 */
export function TrackDetail() {
  const { postId } = useParams<{ postId: string }>();
  const { session, profile, earn } = useShell();
  const navigate = useNavigate();

  const [post, setPost] = useState<PostState>(null);
  const [attempt, setAttempt] = useState(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [croppingCover, setCroppingCover] = useState<File | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [lyricsBusy, setLyricsBusy] = useState(false);

  useEffect(() => {
    if (!postId) return;
    let cancelled = false;
    setPost(null);
    fetchPostDetail(postId, session.user.id)
      .then(p => {
        if (cancelled) return;
        if (!p) {
          setPost('missing');
          return;
        }
        setPost(p);
        setTitle(p.title);
        // The two columns are kept in step by `updateTrackMetadata`; either is a valid
        // starting value, and `description` is the one search reads.
        setDescription(p.description ?? p.caption ?? '');
        setTags(p.tags);
      })
      .catch(() => {
        if (!cancelled) setPost('failed');
      });
    return () => {
      cancelled = true;
    };
  }, [postId, session.user.id, attempt]);

  if (post === 'missing') {
    return (
      <div className="d-page">
        <PageHead title="Song not found" back={BACK} />
        <Card>
          <EmptyState
            icon="music"
            title="This song is not here"
            action={<ButtonLink to="/tracks">Back to songs</ButtonLink>}
          >
            It may have been unpublished.
          </EmptyState>
        </Card>
      </div>
    );
  }

  if (post === 'failed') {
    return (
      <div className="d-page">
        <PageHead title="Song" back={BACK} />
        <ErrorState what="this song" onRetry={() => setAttempt(n => n + 1)} />
      </div>
    );
  }

  if (post === null) {
    return (
      <div className="d-page">
        <PageHead title="Song" back={BACK} />
        <LoadingRows />
      </div>
    );
  }

  // Tags compare as a joined string rather than by reference — `TagField` hands back a new
  // array on every change, so identity would report dirty for an edit that undid itself.
  const dirty =
    title !== post.title ||
    description !== (post.description ?? post.caption ?? '') ||
    tags.join(' ') !== post.tags.join(' ');
  const canSave = dirty && title.trim() !== '' && !saving;

  async function onSave() {
    if (!postId || !isLoaded(post)) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await updateTrackMetadata({
        trackId: post.trackId,
        postId: post.postId,
        title,
        description,
        tags,
      });
      setPost(patched({ title: title.trim(), description: description.trim() || null,
        caption: description.trim() || null, tags }));
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  async function onNewCover(cropped: File) {
    if (!isLoaded(post)) return;
    setCroppingCover(null);
    setCoverBusy(true);
    setError(null);
    try {
      const url = await uploadTrackImage(session.user.id, post.trackId, cropped);
      // Persisted immediately rather than waiting for Save: the bytes are already in the
      // bucket, so an unsaved artwork change is an orphaned object the artist cannot see.
      await updateTrackImage(post.trackId, post.mediaKind, url);
      setPost(patched({ coverUrl: url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the artwork.');
    } finally {
      setCoverBusy(false);
    }
  }

  async function onLyrics(next: { raw: string; format: 'lrc' | 'plain' } | null) {
    if (!isLoaded(post)) return;
    setLyricsBusy(true);
    setError(null);
    try {
      await updateTrackLyrics(post.trackId, next);
      setPost(patched({ lyrics: next?.raw ?? null, lyricsFormat: next?.format ?? null }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the lyrics.');
    } finally {
      setLyricsBusy(false);
    }
  }

  async function onUnpublish() {
    if (!postId) return;
    setRemoving(true);
    try {
      await unpublishPost(postId);
      navigate('/tracks', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unpublish.');
      setRemoving(false);
      setConfirming(false);
    }
  }

  const displayName = profile?.displayName || profile?.username || 'You';
  const video = post.mediaKind === 'video';

  return (
    <div className="d-page">
      <PageHead
        title={post.title}
        sub={`${video ? 'Video' : 'Audio'} · published ${formatDay(post.publishedAt)}`}
        back={BACK}
      />

      <StatCards
        stats={[
          { label: 'Plays', value: post.plays },
          { label: 'Likes', value: post.likes },
          { label: 'Comments', value: post.comments },
          { label: 'Reposts', value: post.reposts },
        ]}
      />

      {/* Above both columns: the cover, the lyrics and Unpublish report here too, and each of
          them can be far from the Details card. */}
      {error && (
        <Note tone="bad" role="alert">
          {error}
        </Note>
      )}

      <div className="d-split d-split--preview">
        <div className="d-stack">
          <Card title="Details" side={saved && !dirty && <span className="hint">Saved</span>}>
            <div className="form">
              <TextField
                label="Title"
                value={title}
                onChange={e => {
                  setTitle(e.target.value);
                  setSaved(false);
                }}
                disabled={saving}
              />
              <TextField
                label="Description"
                value={description}
                onChange={e => {
                  setDescription(e.target.value);
                  setSaved(false);
                }}
                disabled={saving}
                placeholder="What should listeners know about this?"
              />

              {/* Editable after publishing, unlike anything else about how the song is found:
                  a typo'd tag means it cannot be found under the word its artist filed it
                  under, and without this it would stay that way for good.

                  A div, not a label. A label wrapping the field would also wrap each chip's
                  remove button, which makes clicking one ambiguous to assistive tech; the
                  input inside carries its own `aria-label` instead. */}
              <div className="field">
                <span className="field__label">Tags</span>
                <TagField
                  tags={tags}
                  onChange={next => {
                    setTags(next);
                    setSaved(false);
                  }}
                  disabled={saving}
                  label="Tags for this song"
                  placeholder="Type a tag and press Enter"
                />
                {/* No suggestions here, unlike the upload screen: these are the tags this song
                    was published with, and re-adding the moods somebody already pruned would
                    undo the one decision this field exists to record. */}
                <span className="field__help">
                  Listeners never see tags. They help people find the song.
                </span>
              </div>

              <div className="filerow">
                <Button disabled={!canSave} busy={saving} onClick={onSave}>
                  Save changes
                </Button>
                {dirty && (
                  <Button
                    variant="ghost"
                    disabled={saving}
                    onClick={() => {
                      setTitle(post.title);
                      setDescription(post.description ?? post.caption ?? '');
                      setTags(post.tags);
                      setError(null);
                    }}
                  >
                    Discard
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {post.mediaUrl && (
            <Card title={video ? 'Watch the published video' : 'Listen to the published song'}>
              {/* The PUBLISHED file, not the local one — this answers "did the upload
                  actually work", which the phone preview structurally cannot.
                  A <video> for video posts: an <audio> element will happily play an mp4's
                  soundtrack, which is why this looked fine and was quietly useless — you
                  could hear the upload but never see it. */}
              {video ? (
                <video
                  className="player player--video"
                  controls
                  preload="metadata"
                  poster={post.coverUrl ?? undefined}
                  src={post.mediaUrl}
                />
              ) : (
                <audio className="player" controls preload="none" src={post.mediaUrl} />
              )}
            </Card>
          )}

          <LyricsPanel
            lyrics={post.lyrics}
            format={post.lyricsFormat}
            busy={lyricsBusy}
            onSave={(raw, format) => onLyrics({ raw, format })}
            onRemove={() => onLyrics(null)}
          />

          <Card title="Unpublish" tone="danger">
            <p className="hint">
              Takes this song out of feeds and off your profile. Your file is kept.
            </p>
            <Button variant="destructive" onClick={() => setConfirming(true)}>
              Unpublish
            </Button>
          </Card>
        </div>

        <div className="d-stack">
          <Card title="In the app">
            <PostPreview
              displayName={displayName}
              username={profile?.username ?? ''}
              avatarUrl={profile?.avatarUrl ?? null}
              title={title}
              caption={description || null}
              coverUrl={post.coverUrl}
              mediaKind={post.mediaKind}
              plays={post.plays}
              likes={post.likes}
              comments={post.comments}
              reposts={post.reposts}
            />
            <Button
              variant="secondary"
              className="d-wide"
              busy={coverBusy}
              onClick={() => document.getElementById('cover-input')?.click()}
            >
              {video ? 'Change thumbnail' : 'Change cover art'}
            </Button>
            <input
              id="cover-input"
              type="file"
              accept="image/*"
              hidden
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) setCroppingCover(file);
                e.target.value = '';
              }}
            />
            <p className="hint">
              Your title and caption are cut off here exactly where the app cuts them.
            </p>
          </Card>

          <Card title="File">
            <Facts
              items={[
                ['Type', video ? 'Video' : 'Audio'],
                ['Length', formatDuration(post.durationSeconds)],
                ['Size', formatBytes(post.sizeBytes)],
                ['Quality', formatBitrate(bitrateKbps(post.sizeBytes, post.durationSeconds))],
              ]}
            />
          </Card>
        </div>
      </div>

      {croppingCover && (
        <CoverCropper
          file={croppingCover}
          title={post.mediaKind === 'video' ? 'Crop thumbnail' : 'Crop cover art'}
          onCancel={() => setCroppingCover(null)}
          onDone={onNewCover}
        />
      )}

      {confirming && (
        <ConfirmDialog
          title="Unpublish this song?"
          body={`It leaves feeds and your profile straight away. Your file is kept.${unpublishWarning(earn, post.trackId)}`}
          confirmLabel="Unpublish"
          destructive
          busy={removing}
          onConfirm={onUnpublish}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
