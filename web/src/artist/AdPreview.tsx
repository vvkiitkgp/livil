import { useRef, useState, type ReactNode } from 'react';
import { Logo } from '../components/Logo';
import { Icon } from '../dash/Icon';
import { Card } from '../dash/parts';
import { AdOptionName } from '../sponsorship/parts';
import type { AdOption, SponsorshipRequest } from '../sponsorship/types';
import { useAdFile } from './parts';
import { optionsIn } from './rules';

/** What listeners will see and hear, one box per ad option in the request. */
export function AdPreview({ request: r }: { request: SponsorshipRequest }) {
  const options = optionsIn(r.items);
  return (
    <Card title="The ad">
      <div className="d-stack">
        {options.map(o => (
          <div key={o}>
            <h3 className="a-adname">
              <AdOptionName option={o} />
            </h3>
            <div className="a-preview">
              <Preview option={o} request={r} />
            </div>
          </div>
        ))}
        {r.link_url && options.some(o => o !== 'preroll') && (
          <div>
            <span className="hint">A tap opens</span>
            <p className="a-anywhere">
              <SafeLink url={r.link_url} />
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

/** The sponsor typed this. Anything but a web address is shown as text, never as a link. */
export function SafeLink({ url }: { url: string }) {
  return /^https:\/\//i.test(url) ? (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow">
      {url}
    </a>
  ) : (
    <>{url}</>
  );
}

/** One ad option as listeners get it, for the artist and for Livil's check. */
export function Preview({ option, request: r }: { option: AdOption; request: SponsorshipRequest }): ReactNode {
  switch (option) {
    case 'cover':
      return (
        <div className="a-duo">
          <figure>
            <Cover url={r.song_cover_url} />
            <figcaption>Front: your cover</figcaption>
          </figure>
          <figure>
            <AdImage path={r.picture_path} />
            <figcaption>Back: their image</figcaption>
          </figure>
        </div>
      );
    case 'pill':
      return (
        <div className="a-video">
          <Cover url={r.song_cover_url} />
          <span className="a-pill">
            Sponsored by <AdImage path={r.picture_path} />
          </span>
        </div>
      );
    case 'notification':
      return (
        <div className="a-push">
          <span className="a-push__logo">
            <Logo size={22} />
          </span>
          <div>
            <b>This song is sponsored by {r.company_name}</b>
            {r.message && <p>{r.message}</p>}
          </div>
        </div>
      );
    case 'preroll':
      return <Preroll request={r} />;
  }
}

const Cover = ({ url }: { url: string | null }) =>
  url ? (
    <img src={url} alt="" />
  ) : (
    <span className="a-noimage">
      <Icon name="music" />
    </span>
  );

function AdImage({ path }: { path: string | null }) {
  const { url, failed } = useAdFile(path);
  if (url) return <img src={url} alt="The sponsor’s image" />;
  return <span className="a-noimage">{(failed || !path) && <Icon name="warning" />}</span>;
}

function Preroll({ request: r }: { request: SponsorshipRequest }) {
  const { url, failed } = useAdFile(r.preroll_path);
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [broken, setBroken] = useState(false);
  const seconds = r.preroll_ms ? `, ${Math.round(r.preroll_ms / 1000)} s` : '';
  if (failed || broken || !r.preroll_path) {
    return <p className="hint">This ad could not be loaded.</p>;
  }
  // The ad is the same kind as the song: a video song gets a video ad.
  if (r.song_kind === 'video') {
    return (
      <video
        className="a-videoad"
        src={url ?? undefined}
        controls
        playsInline
        preload="metadata"
        aria-label="The sponsor’s video ad"
        onError={() => {
          if (url) setBroken(true);
        }}
      />
    );
  }
  return (
    <div className="a-preroll">
      <button
        type="button"
        className="a-play"
        aria-label={playing ? 'Pause the ad' : 'Play the ad'}
        disabled={!url}
        onClick={() => {
          const el = audio.current;
          if (!el) return;
          if (playing) el.pause();
          else el.play().catch(() => setBroken(true));
        }}
      >
        <Icon name={playing ? 'pause' : 'play'} />
      </button>
      <div className="a-join">
        <span>Their ad{seconds}</span>
        <span>{r.song_title}</span>
      </div>
      {url && (
        <audio
          ref={audio}
          src={url}
          preload="none"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setBroken(true)}
        />
      )}
    </div>
  );
}
