import type { ReactNode } from 'react';
import { Icon } from '../dash/Icon';
import { Logo } from '../components/Logo';
import { PreviewButton } from './PhonePreview';
import type { AdOption, SongKind } from '../sponsorship/types';

export type AdLookProps = {
  option: AdOption;
  song: { title: string; artist: string; coverUrl: string | null; kind: SongKind };
  company: string;
  /** Addresses the browser can open. Null while there is none to show. */
  picture: string | null;
  preroll: string | null;
  message: string | null;
};

const Picture = ({ url, alt }: { url: string | null; alt: string }) =>
  url ? (
    <img src={url} alt={alt} />
  ) : (
    <span className="a-noimage">
      <Icon name="music" />
    </span>
  );

/** What listeners will see or hear, before sending and after. */
export function AdLook(props: AdLookProps) {
  return (
    <>
      <div className="a-preview">{look(props)}</div>
      <PreviewButton {...props} />
    </>
  );
}

function look({ option, song, company, picture, preroll, message }: AdLookProps): ReactNode {
  switch (option) {
    case 'cover':
      return (
        <div className="a-duo">
          <figure>
            <Picture url={song.coverUrl} alt="" />
            <figcaption>Front: song cover</figcaption>
          </figure>
          <figure>
            <Picture url={picture} alt="Your image" />
            <figcaption>Back: your image</figcaption>
          </figure>
        </div>
      );
    case 'pill':
      return (
        <div className="a-video">
          <Picture url={song.coverUrl} alt="" />
          <span className="a-pill">
            Sponsored by <Picture url={picture} alt="your image" />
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
            <b>This song is sponsored by {company}</b>
            <p>{message || <span className="hint">Your text shows here</span>}</p>
          </div>
        </div>
      );
    case 'preroll':
      return (
        <div className="d-stack s-preroll">
          <div className="a-join">
            <span>Your ad, 10 s</span>
            <span>{song.title}</span>
          </div>
          {preroll &&
            (song.kind === 'video' ? (
              <video className="a-videoad" src={preroll} controls playsInline preload="metadata" aria-label="Your video ad" />
            ) : (
              <audio src={preroll} controls preload="metadata" aria-label="Your audio ad" />
            ))}
        </div>
      );
  }
}
