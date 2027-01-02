import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Dialog } from '../artist/parts';
import { Button } from '../components/Button';
import { Icon } from '../dash/Icon';
import type { SongKind } from '../sponsorship/types';
import { useLocalUrl } from './useLocalUrl';
import { AD_SECONDS, clock, trimFile } from './trim';

/** Picks which 10 seconds of a longer file to keep. */
export function TrimDialog({
  file,
  kind,
  seconds,
  onCancel,
  onDone,
}: {
  file: File;
  kind: SongKind;
  /** How long the whole file is. */
  seconds: number;
  onCancel: () => void;
  onDone: (trimmed: File) => void;
}) {
  const url = useLocalUrl(file);
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [start, setStart] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!playing) return;
    // `timeupdate` comes four times a second, which would play past the end.
    let frame = requestAnimationFrame(function watch() {
      const el = media.current;
      if (el && el.currentTime >= start + AD_SECONDS) el.pause();
      frame = requestAnimationFrame(watch);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, start]);

  const move = (to: number) => {
    setStart(to);
    setFailed(false);
    media.current?.pause();
    if (media.current) media.current.currentTime = to;
  };
  const play = () => {
    const el = media.current;
    if (!el) return;
    if (playing) {
      el.pause();
      return;
    }
    el.currentTime = start;
    el.play().catch(() => setPlaying(false));
  };
  const trim = async () => {
    media.current?.pause();
    setBusy(true);
    setFailed(false);
    try {
      onDone(await trimFile(file, kind, start));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  const props = {
    ref: media,
    src: url ?? undefined,
    preload: 'auto',
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
  } as const;
  const from = clock(start);
  const to = clock(start + AD_SECONDS);
  return (
    <Dialog
      title="Choose your 10 seconds"
      busy={busy}
      onClose={onCancel}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button busy={busy} onClick={() => void trim()}>
            Use these 10 seconds
          </Button>
        </>
      }
    >
      <p className="hint">This file is {clock(seconds)} long. Drag the box to the part you want.</p>
      {kind === 'video' ? <video {...props} className="s-trim__video" playsInline /> : <audio {...props} />}
      <div className="s-trim">
        <button type="button" className="a-play" aria-label={playing ? 'Pause' : 'Play these 10 seconds'} disabled={busy} onClick={play}>
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <input
          type="range"
          className="s-trim__bar"
          // The handle is as wide as the part that is kept.
          style={{ '--kept': `${(AD_SECONDS / seconds) * 100}%` } as CSSProperties}
          min={0}
          max={Math.floor((seconds - AD_SECONDS) * 10) / 10}
          step={0.1}
          value={start}
          disabled={busy}
          aria-label="Where your ad starts"
          aria-valuetext={`${from} to ${to}`}
          onChange={e => move(Number(e.target.value))}
        />
      </div>
      <p className="s-trim__time" role="status">
        {busy ? 'Trimming. This can take a moment.' : `${from} to ${to}`}
      </p>
      {failed && (
        <span className="field__help" data-error role="alert">
          This browser could not trim the file. Try Chrome on a computer, or choose a file that is already 10 seconds.
        </span>
      )}
    </Dialog>
  );
}
