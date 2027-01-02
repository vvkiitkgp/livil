import { useEffect, useId, useState, type ReactNode } from 'react';
import { CoverCropper } from '../components/CoverCropper';
import { Icon } from '../dash/Icon';
import { acceptFor, fileProblem, isPicture, type FileUse } from './files';

/** A local address for a picked file, released when it changes. */
export function useLocalUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

/**
 * Picks one file and says at once if it cannot be used. Nothing is uploaded here. Pictures are
 * cropped to a square, which also drops the hidden details a phone saves with a photo.
 */
export function FileField({
  label,
  hint,
  use,
  file,
  onPick,
  error,
  check,
  mark,
  round,
}: {
  label: ReactNode;
  hint: string;
  use: FileUse;
  file: File | null;
  onPick: (file: File | null) => void;
  error?: string | null;
  /** A further check, such as how long a clip is. Resolves to the problem in words. */
  check?: (file: File) => Promise<string | null>;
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
  const url = useLocalUrl(use === 'picture' ? file : null);
  const shown = problem ?? error;

  async function pick(picked: File) {
    setProblem(null);
    setChecking(true);
    let wrong = fileProblem(picked, use);
    if (!wrong && use === 'picture' && !(await isPicture(picked))) {
      wrong = 'This picture cannot be opened. Choose another one.';
    }
    if (!wrong && check) wrong = await check(picked);
    setChecking(false);
    setProblem(wrong);
    if (!wrong && use === 'picture') setCropping(picked);
    else onPick(wrong ? null : picked);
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
