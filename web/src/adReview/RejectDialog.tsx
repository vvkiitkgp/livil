import { useId, useState } from 'react';
import { Dialog } from '../artist/parts';
import { Button } from '../components/Button';
import { Icon } from '../dash/Icon';
import { COMMON_REASONS, MAX_REASON } from './rules';

/** Asks for the sentence the sponsor will read. */
export function RejectDialog({
  company,
  approved,
  busy,
  error,
  onReject,
  onClose,
}: {
  company: string;
  /** The artist can already see it. */
  approved: boolean;
  busy: boolean;
  error: string | null;
  onReject: (reason: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const problem = missing ? 'Write a reason first. The sponsor needs to know what to change.' : error;
  const change = (text: string) => {
    setReason(text);
    setMissing(false);
  };

  return (
    <Dialog
      title="Reject this ad?"
      busy={busy}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            busy={busy}
            onClick={() => (reason.trim() ? onReject(reason.trim()) : setMissing(true))}
          >
            Reject ad
          </Button>
        </>
      }
    >
      <p className="hint">
        {company} gets your reason word for word. This closes the request and cannot be undone.
        {approved && ' The artist will see it as cancelled.'}
      </p>
      <div>
        <p className="field__label">Start from a common reason</p>
        <div className="ar-reasons">
          {COMMON_REASONS.map(text => (
            <Button key={text} variant="secondary" size="sm" disabled={busy} onClick={() => change(text)}>
              {text}
            </Button>
          ))}
        </div>
      </div>
      <div className="field">
        <label className="field__label" htmlFor={id}>
          Reason for the sponsor
        </label>
        <textarea
          id={id}
          className="field__input field__input--area"
          rows={4}
          maxLength={MAX_REASON}
          placeholder="Say what is wrong and what to change"
          value={reason}
          disabled={busy}
          aria-invalid={missing || undefined}
          aria-describedby={`${id}-help`}
          onChange={e => change(e.target.value)}
        />
        <span id={`${id}-help`} className="field__help">
          {MAX_REASON - reason.length} characters left
        </span>
        {problem && (
          <p className="ar-error" role="alert">
            <Icon name="warning" size={16} />
            <span>{problem}</span>
          </p>
        )}
      </div>
    </Dialog>
  );
}
