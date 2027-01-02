import { useState } from 'react';
import { Preview, SafeLink } from '../artist/AdPreview';
import { Dialog, useAdFile } from '../artist/parts';
import { optionsIn } from '../artist/rules';
import { Button } from '../components/Button';
import { Icon } from '../dash/Icon';
import { Card } from '../dash/parts';
import { AdOptionName } from '../sponsorship/parts';
import type { AdOption } from '../sponsorship/types';
import type { AdForReview } from './api';
import { hostOf, isTooLong } from './rules';

const ABOUT: Record<AdOption, string> = {
  cover: 'The cover turns while the song plays. A tap on the back opens the link.',
  pill: 'It stays on the video while the song plays. The picture is cut to a circle.',
  notification: 'It comes 10 seconds into the song. A tap opens the link.',
  preroll: 'It plays before the song. On a locked phone only its sound is heard.',
};

/** Everything the sponsor sent, each ad the way a listener gets it. */
export function AdToCheck({ ad }: { ad: AdForReview }) {
  return (
    <Card title="The ad">
      <div className="d-stack">
        {optionsIn(ad.items).map(option => (
          <section key={option} className="ar-option">
            <h3>
              <AdOptionName option={option} />
            </h3>
            <p className="hint">{ABOUT[option]}</p>
            <div className="a-preview">
              <Look option={option} ad={ad} />
            </div>
          </section>
        ))}
        {ad.link_url && (
          <section className="ar-option">
            <h3>Link</h3>
            <LinkToCheck url={ad.link_url} />
          </section>
        )}
      </div>
    </Card>
  );
}

function Look({ option, ad }: { option: AdOption; ad: AdForReview }) {
  switch (option) {
    case 'cover':
      return (
        <div className="a-duo">
          <figure>
            {ad.song_cover_url ? (
              <img src={ad.song_cover_url} alt="The song’s cover" />
            ) : (
              <span className="a-noimage">
                <Icon name="music" />
              </span>
            )}
            <figcaption>Front: song cover</figcaption>
          </figure>
          <SponsorPicture path={ad.picture_path} caption="Back: their picture" />
        </div>
      );
    case 'pill':
      return (
        <div className="a-duo">
          <Preview option="pill" request={ad} />
          <SponsorPicture path={ad.picture_path} caption="Their full picture" />
        </div>
      );
    case 'notification':
      return <Preview option="notification" request={ad} />;
    case 'preroll':
      return <Retryable>{retry => <Preroll ad={ad} onRetry={retry} />}</Retryable>;
  }
}

/** Starts its content again from nothing, which is how a file is asked for a second time. */
function Retryable({ children }: { children: (retry: () => void) => React.ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  return <div key={attempt}>{children(() => setAttempt(n => n + 1))}</div>;
}

const NotLoaded = ({ what, onRetry }: { what: string; onRetry: () => void }) => (
  <div className="ar-error" role="alert">
    <Icon name="warning" size={16} />
    <span>{what} did not load.</span>
    <Button variant="ghost" size="sm" onClick={onRetry}>
      Try again
    </Button>
  </div>
);

const SponsorPicture = (props: { path: string | null; caption: string }) => (
  <Retryable>{retry => <PictureFile {...props} onRetry={retry} />}</Retryable>
);

function PictureFile({ path, caption, onRetry }: { path: string | null; caption: string; onRetry: () => void }) {
  const { url, failed } = useAdFile(path);
  const [broken, setBroken] = useState(false);
  const [open, setOpen] = useState(false);
  if (failed || broken || !path) return <NotLoaded what="Their picture" onRetry={onRetry} />;
  return (
    <figure>
      {url ? (
        <button type="button" className="ar-zoom" aria-label="Show their picture larger" onClick={() => setOpen(true)}>
          <img src={url} alt="The sponsor’s picture" onError={() => setBroken(true)} />
        </button>
      ) : (
        <span className="a-noimage" role="status" aria-label="Loading" />
      )}
      <figcaption>{caption}</figcaption>
      {open && url && (
        <Dialog
          title="Their picture"
          onClose={() => setOpen(false)}
          actions={
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Close
            </Button>
          }
        >
          <img className="ar-large" src={url} alt="The sponsor’s picture" />
        </Dialog>
      )}
    </figure>
  );
}

/**
 * The length shown is read from the file itself. `preroll_ms` is only what the sponsor's
 * browser said, and the database has no way to check it.
 */
function Preroll({ ad, onRetry }: { ad: AdForReview; onRetry: () => void }) {
  const { url, failed } = useAdFile(ad.preroll_path);
  const [broken, setBroken] = useState(false);
  const [seconds, setSeconds] = useState<number | null>(null);
  const what = ad.song_kind === 'video' ? 'Their video' : 'Their sound';
  if (failed || broken || !ad.preroll_path) return <NotLoaded what={what} onRetry={onRetry} />;
  if (!url) return <p className="hint" role="status">Loading…</p>;
  const media = {
    src: url,
    controls: true,
    preload: 'metadata',
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => setSeconds(e.currentTarget.duration),
    onDurationChange: (e: React.SyntheticEvent<HTMLMediaElement>) => setSeconds(e.currentTarget.duration),
    onError: () => setBroken(true),
  } as const;
  return (
    <div className="ar-media">
      {ad.song_kind === 'video' ? (
        <video {...media} className="a-videoad" playsInline aria-label="The sponsor’s video ad" />
      ) : (
        <audio {...media} aria-label="The sponsor’s sound ad" />
      )}
      {seconds !== null && Number.isFinite(seconds) && <Length seconds={seconds} />}
    </div>
  );
}

function Length({ seconds }: { seconds: number }) {
  const text = `${seconds.toFixed(1)} seconds`;
  return isTooLong(seconds) ? (
    <p className="ar-error" role="alert">
      <Icon name="warning" size={16} />
      <span>This file is {text} long. The limit is 10.</span>
    </p>
  ) : (
    <p className="hint">
      Length of this file: <b>{text}</b>
    </p>
  );
}

function LinkToCheck({ url }: { url: string }) {
  const host = hostOf(url);
  return (
    <div className="a-preview ar-link">
      <div className="a-anywhere">
        {host && <b>{host}</b>}
        <span className="hint">{host ? url : <SafeLink url={url} />}</span>
      </div>
      {host && (
        <a className="btn btn--secondary btn--md" href={url} target="_blank" rel="noopener noreferrer nofollow">
          Open link
        </a>
      )}
    </div>
  );
}
