import { useId, useState, type ReactNode } from 'react';
import { CoverCropper } from '../components/CoverCropper';
import { Icon } from '../dash/Icon';
import { acceptFor, fileProblem, isPicture, isTooShort, MAX_MB_TO_TRIM, mediaLength, needsTrim, type FileUse } from './files';
import { TrimDialog } from './TrimDialog';
import { useLocalUrl } from './useLocalUrl';

/**
 * Picks one file and says at once if it cannot be used. Nothing is uploaded here. Pictures are
 * cropped to a square, which also drops the hidden details a phone saves with a photo. Sound and
 * video longer than an ad is trimmed.
 */
export function FileField({
  label,
  hint,
  use,
  file,
  onPick,
  error,
  mark,
  round,
}: {
  label: ReactNode;
  hint: string;
  use: FileUse;
  file: File | null;
  /** `ms` is how long a sound or video is. */
  onPick: (file: File | null, ms?: number) => void;
  error?: string | null;
  /** Shown before the name when nothing new is picked. */
  mark?: ReactNode;
  /** The picture is shown as a circle, so the crop shows one too. */
  round?: boolean;
}) {
  const id = useId();
  const [problem, setProblem] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  /** The picture as it was picked, so the crop can be changed later. */
  const [original, setOriginal] = useState<File | null>(null);
  const [cropping, setCropping] = useState<File | null>(null);
  /** The file that was too long, kept so another part of it can be chosen. */
  const [long, setLong] = useState<{ file: File; seconds: number } | null>(null);
  const [trimming, setTrimming] = useState<{ file: File; seconds: number } | null>(null);
  const url = useLocalUrl(use === 'picture' ? file : null);
  const shown = problem ?? error;

  async function pick(picked: File) {
    setProblem(null);
    setChecking(true);
    let wrong = fileProblem(picked, use, use === 'picture' ? undefined : MAX_MB_TO_TRIM);
    let ms: number | null = null;
    if (!wrong && use === 'picture' && !(await isPicture(picked))) {
      wrong = 'This picture cannot be opened. Choose another one.';
    } else if (!wrong && use !== 'picture') {
      ms = await mediaLength(picked, use);
      if (ms === null) wrong = 'This file cannot be opened. Choose another one.';
      else if (isTooShort(ms)) wrong = 'This file is less than 1 second long. Choose another one.';
      else if (!needsTrim(ms)) wrong = fileProblem(picked, use);
    }
    setChecking(false);
    setProblem(wrong);
    if (!wrong && use === 'picture') setCropping(picked);
    else if (ms !== null && needsTrim(ms)) setTrimming({ file: picked, seconds: ms / 1000 });
    else {
      setLong(null);
      onPick(wrong ? null : picked, ms ?? undefined);
    }
  }

  async function useTrimmed(trimmed: File) {
    if (use === 'picture') return;
    const ms = await mediaLength(trimmed, use);
    const wrong = ms === null || isTooShort(ms) || needsTrim(ms) ? 'That part could not be used. Choose another one.' : fileProblem(trimmed, use);
    setProblem(wrong);
    setLong(trimming);
    setTrimming(null);
    onPick(wrong ? null : trimmed, ms ?? undefined);
  }

  return (
    <div className="field" role="group" aria-labelledby={`${id}-label`}>
      <span className="field__label" id={`${id}-label`}>
        {label}
      </span>
      <div className="s-file" data-error={shown ? true : undefined}>
        {url ? <img className="a-mark" src={url} alt="" /> : (mark ?? <Icon name="upload" />)}
        <span className="s-file__name">
          {checking ? 'Checking the file…' : file ? <b>{file.name}</b> : <span className="hint">{hint}</span>}
        </span>
        {url && original && (
          <button type="button" className="btn btn--ghost btn--md" onClick={() => setCropping(original)}>
            Crop
          </button>
        )}
        {file && long && (
          <button type="button" className="btn btn--ghost btn--md" onClick={() => setTrimming(long)}>
            Trim
          </button>
        )}
        {file && (
          <button type="button" className="btn btn--ghost btn--md" onClick={() => onPick(null)}>
            Remove
          </button>
        )}
        <input
          id={id}
          type="file"
          className="visually-hidden"
          accept={acceptFor(use)}
          disabled={checking}
          aria-describedby={shown ? `${id}-help` : undefined}
          onChange={e => {
            const picked = e.target.files?.[0];
            // Cleared so picking the same file again after fixing it still counts as a change.
            e.target.value = '';
            if (picked) void pick(picked);
          }}
        />
        <label htmlFor={id} className="btn btn--secondary btn--md">
          {file ? 'Change' : 'Choose file'}
          <span className="visually-hidden">, {typeof label === 'string' ? label : hint}</span>
        </label>
      </div>
      {shown && (
        <span className="field__help" id={`${id}-help`} data-error role="alert">
          {shown}
        </span>
      )}
      {trimming && use !== 'picture' && (
        <TrimDialog
          file={trimming.file}
          kind={use}
          seconds={trimming.seconds}
          onCancel={() => setTrimming(null)}
          onDone={useTrimmed}
        />
      )}
      {cropping && (
        <CoverCropper
          file={cropping}
          title="Crop to a square"
          round={round}
          onCancel={() => setCropping(null)}
          onDone={cropped => {
            setOriginal(cropping);
            setCropping(null);
            onPick(cropped);
          }}
        />
      )}
    </div>
  );
}
