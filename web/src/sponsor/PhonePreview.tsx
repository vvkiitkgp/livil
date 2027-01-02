import { useRef, useState, type ReactNode } from 'react';
import { Dialog } from '../artist/parts';
import { Button } from '../components/Button';
import { Logo } from '../components/Logo';
import { Icon } from '../dash/Icon';
import { optionName } from '../sponsorship/options';
import type { AdOption } from '../sponsorship/types';
import type { AdLookProps } from './AdLook';

const PREROLL_SECONDS = 10;

const ABOUT: Record<AdOption, string> = {
  cover: 'The cover turns while the song plays. A tap on your side opens your link.',
  pill: 'It stays on the video while the song plays. Your image is cut to a circle. A tap opens your link.',
  notification: 'It comes once, 10 seconds into the song. A tap opens your link.',
  preroll: 'It plays before the song starts. The yellow part of the bar is your ad.',
};

/** Opens a phone that shows this ad the way the app will. */
export function PreviewButton(props: AdLookProps) {
  const [open, setOpen] = useState(false);
  const name = optionName(props.option);
  return (
    <>
      <Button variant="secondary" aria-label={`Preview, ${name}`} onClick={() => setOpen(true)}>
        Preview
      </Button>
      {open && (
        <Dialog
          title={`Preview: ${name}`}
          onClose={() => setOpen(false)}
          actions={
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Close
            </Button>
          }
        >
          <p className="hint">{ABOUT[props.option]}</p>
          <Phone {...props} />
        </Dialog>
      )}
    </>
  );
}

const Art = ({ url, empty }: { url: string | null; empty: ReactNode }) =>
  url ? <img src={url} alt="" /> : <span className="p-empty">{empty}</span>;

const BARS = Array.from({ length: 44 }, (_, i) => 20 + 75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.61 + 1)));
const AD_BARS = 4;

/** The app's full-screen player. Sizes are the app's own, and the CSS scales the whole phone. */
function Phone({ option, song, company, picture, preroll, message }: AdLookProps) {
  const media = useRef<HTMLMediaElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [second, setSecond] = useState(0);
  const [broken, setBroken] = useState(false);

  const video = song.kind === 'video';
  const isAd = option === 'preroll';
  const by = `Sponsored by ${company}`;
  const noPicture = 'Your image shows here';
  const songArt = <Art url={song.coverUrl} empty={<Icon name="music" size={72} />} />;
  const countdown = <time>{Math.max(0, Math.ceil(PREROLL_SECONDS - second))} s</time>;
  const player = {
    src: preroll ?? undefined,
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onEnded: () => setSecond(0),
    onTimeUpdate: () => setSecond(media.current?.currentTime ?? 0),
    onError: () => setBroken(true),
  };
  const toggle = () => {
    const el = media.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => setBroken(true));
    else el.pause();
  };

  return (
    <div className="p-fit">
      <div className="p-phone">
        <span className="p-clock">11:42</span>
        <span className="p-island" />

        {video ? (
          <div className="p-video">
            {isAd && preroll ? (
              <video {...player} ref={el => void (media.current = el)} playsInline preload="auto" aria-label="Your video ad" />
            ) : isAd ? (
              <span className="p-empty">Your video shows here</span>
            ) : (
              songArt
            )}
            <span className="p-shade" />
          </div>
        ) : (
          <div className="p-flip" data-turning={option === 'cover' || undefined}>
            <div className="p-turn">
              <div className="p-face">
                {songArt}
                {isAd && (
                  <span className="p-by">
                    <span>{by}</span>
                    {countdown}
                  </span>
                )}
              </div>
              {option === 'cover' && (
                <div className="p-face p-back">
                  <Art url={picture} empty={noPicture} />
                  <span className="p-by">
                    <span>{by}</span>
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
        {!video && isAd && preroll && <audio {...player} ref={el => void (media.current = el)} preload="auto" />}

        {video && isAd && (
          <span className="p-chip">
            {by} {countdown}
          </span>
        )}
        {option === 'pill' && (
          <span className="p-pill">
            <span>
              <small>Sponsored by</small>
              <b>{company}</b>
            </span>
            <i>
              <Art url={picture} empty={<Icon name="music" />} />
            </i>
          </span>
        )}
        {option === 'notification' && (
          <div className="p-note">
            <span className="p-note__logo">
              <Logo size={28} />
            </span>
            <span>
              <b>This song is sponsored by {company}</b>
              <span>{message || 'Your text shows here'}</span>
            </span>
            <small>now</small>
          </div>
        )}

        <div className="p-info">
          <b>{song.title}</b>
          <span>{song.artist}</span>
        </div>
        <div className="p-bars" aria-hidden="true">
          {BARS.map((height, i) => (
            <i
              key={i}
              data-ad={(isAd && i < AD_BARS) || undefined}
              data-played={(isAd ? i < (second / PREROLL_SECONDS) * AD_BARS : i < 12) || undefined}
              style={{ height: `${height}%` }}
            />
          ))}
        </div>
        {isAd && preroll ? (
          <button type="button" className="p-play" aria-label={playing ? 'Pause your ad' : 'Play your ad'} onClick={toggle}>
            <Icon name={playing ? 'pause' : 'play'} size={34} />
          </button>
        ) : (
          <span className="p-play">
            <Icon name="pause" size={34} />
          </span>
        )}
      </div>
      {isAd && (
        <p className="hint" role="status">
          {broken
            ? 'Your ad could not be played.'
            : preroll
              ? 'Press play on the phone to run your ad.'
              : 'Add your 10-second file to play it here.'}
        </p>
      )}
    </div>
  );
}
