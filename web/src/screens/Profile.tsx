import { useEffect, useState } from 'react';
import {
  BIO_MAX,
  DISPLAY_NAME_MAX,
  MAX_LINKS,
  updateProfile,
  validateLink,
} from '@shared/services/profile';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { TextField } from '../components/TextField';
import { CoverCropper } from '../components/CoverCropper';
import { uploadAvatar } from '../upload/images';
import { useShell } from '../components/AppShell';
import { Icon } from '../dash/Icon';
import { Card, ErrorState, LoadingRows, Note, PageHead, StatusLabel } from '../dash/parts';
import { fetchProfileLinks } from '../data/creator';

/**
 * Profile editing.
 *
 * What is NOT here is as deliberate as what is. `username` is displayed and cannot be
 * changed — it is permanent for life via a database trigger, claimed once through
 * `claim_username`, never through an update. Birthday and phone, which the mobile editor
 * collects, are absent: they are private-profile fields and a creator operations tool has no
 * business asking for them.
 *
 * The update payload is built in `shared/services/profile.ts` as an explicit literal rather
 * than from form state, so no stray field can reach a column nothing guards.
 */
export function Profile() {
  const { session, profile, profileFailed, reloadProfile } = useShell();

  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [links, setLinks] = useState<string[]>([]);
  // Apart from `links` because Save writes the whole list: saving before it loaded, or after
  // the load failed, would delete the artist's real links.
  const [linksState, setLinksState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const [cropping, setCropping] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Seed from the shell's copy when it arrives, then own the state locally.
  useEffect(() => {
    if (!profile || loaded) return;
    setDisplayName(profile.displayName ?? '');
    setBio(profile.bio ?? '');
    setAvatarUrl(profile.avatarUrl);
    setLoaded(true);
  }, [profile, loaded]);

  // `links` is not on the shell's projection, so it needs its own read.
  useEffect(() => {
    let cancelled = false;
    setLinksState('loading');
    fetchProfileLinks(session.user.id)
      .then(l => {
        if (cancelled) return;
        setLinks(l);
        setLinksState('ready');
      })
      .catch(() => {
        if (!cancelled) setLinksState('failed');
      });
    return () => {
      cancelled = true;
    };
  }, [session.user.id, attempt]);

  const linkErrors = links.map(validateLink);
  const firstLinkError = linkErrors.find(Boolean) ?? null;
  const overName = displayName.trim().length > DISPLAY_NAME_MAX;
  const overBio = bio.trim().length > BIO_MAX;
  const canSave = loaded && !saving && !uploading && !firstLinkError && !overName && !overBio;

  async function onPickedAvatar(cropped: File) {
    setCropping(null);
    setUploading(true);
    setError(null);
    try {
      const url = await uploadAvatar(session.user.id, cropped);
      // Persist immediately: an uploaded-but-unsaved avatar is a file in the bucket that
      // nothing points at, and the artist has no way to know that happened.
      await updateProfile(session.user.id, {
        displayName: displayName || null,
        bio: bio || null,
        links,
        avatarUrl: url,
      });
      setAvatarUrl(url);
      setSaved(true);
      reloadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update your photo.');
    } finally {
      setUploading(false);
    }
  }

  async function onSave() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await updateProfile(session.user.id, {
        displayName: displayName || null,
        bio: bio || null,
        links,
      });
      setSaved(true);
      reloadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  }

  const head = <PageHead title="Profile" sub="How you appear in the app." />;
  // `loaded` first: a refresh after Save that fails must not replace the form.
  if ((profileFailed && !loaded) || linksState === 'failed') {
    return (
      <div className="d-page">
        {head}
        <ErrorState
          what="your profile"
          onRetry={() => {
            reloadProfile();
            setAttempt(n => n + 1);
          }}
        />
      </div>
    );
  }
  if (!loaded || linksState === 'loading') {
    return (
      <div className="d-page">
        {head}
        <LoadingRows rows={4} />
      </div>
    );
  }

  return (
    <div className="d-page">
      {head}
      <Card className="d-narrow">
        <div className="form">
          <div className="avatarpick">
            <Avatar url={avatarUrl} name={displayName || profile?.username || ''} size={72} />
            <div>
              <Button
                variant="secondary"
                busy={uploading}
                onClick={() => document.getElementById('avatar-input')?.click()}
              >
                {avatarUrl ? 'Change photo' : 'Add photo'}
              </Button>
              <p className="hint">Saved as soon as you crop it.</p>
            </div>
            <input
              id="avatar-input"
              type="file"
              accept="image/*"
              hidden
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) setCropping(file);
                e.target.value = '';
              }}
            />
          </div>

          <TextField
            label="Name"
            value={displayName}
            onChange={e => {
              setDisplayName(e.target.value);
              setSaved(false);
            }}
            disabled={saving}
            hint={`${displayName.trim().length} of ${DISPLAY_NAME_MAX}`}
            error={
              overName ? `${displayName.trim().length} of ${DISPLAY_NAME_MAX}, too long` : null
            }
          />

          <TextField
            label="Bio"
            value={bio}
            onChange={e => {
              setBio(e.target.value);
              setSaved(false);
            }}
            disabled={saving}
            placeholder="One line about you"
            hint={`${bio.trim().length} of ${BIO_MAX}`}
            error={overBio ? `${bio.trim().length} of ${BIO_MAX}, too long` : null}
          />

          <div className="field">
            <span className="field__label">Links</span>
            {links.map((link, i) => (
              <div className="linkrow" key={i}>
                <input
                  type="url"
                  className="field__input"
                  aria-label={`Link ${i + 1}`}
                  aria-invalid={linkErrors[i] ? true : undefined}
                  aria-describedby={linkErrors[i] ? 'link-error' : undefined}
                  value={link}
                  placeholder="https://"
                  disabled={saving}
                  onChange={e => {
                    const next = [...links];
                    next[i] = e.target.value;
                    setLinks(next);
                    setSaved(false);
                  }}
                />
                <button
                  type="button"
                  className="d-iconbtn"
                  disabled={saving}
                  aria-label={`Remove link ${i + 1}`}
                  onClick={() => {
                    setLinks(links.filter((_, j) => j !== i));
                    setSaved(false);
                  }}
                >
                  <Icon name="close" />
                </button>
              </div>
            ))}
            {firstLinkError && (
              <span id="link-error" className="field__help" data-error role="alert">
                {firstLinkError}
              </span>
            )}
            {links.length < MAX_LINKS && (
              <div>
                <Button variant="ghost" disabled={saving} onClick={() => setLinks([...links, ''])}>
                  <Icon name="plus" size={16} />
                  Add link
                </Button>
              </div>
            )}
          </div>

          {/* Permanent, and shown rather than hidden — an unchangeable field the artist can
              see is honest; one that is simply missing looks like an oversight. */}
          <div className="field">
            <span className="field__label">Username</span>
            <span className="d-row">
              @{profile?.username ?? '—'}
              <StatusLabel icon="lock">Permanent</StatusLabel>
            </span>
            <span className="field__help">It cannot be changed, here or in the app.</span>
          </div>

          {error && (
            <Note tone="bad" role="alert">
              {error}
            </Note>
          )}

          <div className="filerow">
            <Button disabled={!canSave} busy={saving} onClick={onSave}>
              Save changes
            </Button>
            {saved && !saving && (
              <span className="hint" role="status">
                Saved
              </span>
            )}
          </div>
        </div>
      </Card>

      {cropping && (
        <CoverCropper
          file={cropping}
          title="Crop your photo"
          outputPx={512}
          round
          onCancel={() => setCropping(null)}
          onDone={onPickedAvatar}
        />
      )}
    </div>
  );
}
