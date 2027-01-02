import { useEffect, useId, useState, type ReactNode } from 'react';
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

/** Picks one file and says at once if it cannot be used. Nothing is uploaded here. */
export function FileField({
  label,
  hint,
  use,
  file,
  onPick,
  error,
  check,
  mark,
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
}) {
  const id = useId();
  const [problem, setProblem] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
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
    onPick(wrong ? null : picked);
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
    </div>
  );
}
