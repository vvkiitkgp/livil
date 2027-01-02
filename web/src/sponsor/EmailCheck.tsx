import { useState, type KeyboardEvent } from 'react';
import { Button } from '../components/Button';
import { ResendButton } from '../components/ResendButton';
import { TextField } from '../components/TextField';
import { Icon } from '../dash/Icon';
import { checkEmailCode, resendSponsorCode, sendEmailCode } from './signIn';

/** The email field, its Verify button, and the code box that opens under it. */
export function EmailCheck({
  email,
  onEmail,
  sentTo,
  onSent,
  verified,
  error,
  onLogIn,
}: {
  email: string;
  onEmail: (email: string) => void;
  sentTo: string | null;
  onSent: (email: string | null) => void;
  /** The address is theirs. They are signed in by now, so it cannot be changed. */
  verified: boolean;
  error?: string;
  onLogIn?: () => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; inUse?: boolean } | null>(null);
  const waiting = !verified && sentTo !== null;

  async function send() {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setProblem({ text: 'Enter your email address.' });
      return;
    }
    setProblem(null);
    setBusy(true);
    const sent = await sendEmailCode(email);
    // A project that asks for no confirmation signs them in now, and the page changes.
    if ('signedIn' in sent) return;
    setBusy(false);
    if ('problem' in sent) setProblem({ text: sent.problem, inUse: sent.inUse });
    else onSent(email.trim());
  }

  async function check() {
    if (sentTo === null) return;
    if (!/^\d{6,10}$/.test(code)) {
      setProblem({ text: 'Enter the code from the email. It is only numbers.' });
      return;
    }
    setProblem(null);
    setBusy(true);
    const wrong = await checkEmailCode(sentTo, code);
    // Right: they are signed in, and the page comes back with the email ticked.
    if (wrong === null) return;
    setBusy(false);
    setProblem({ text: wrong });
  }

  /** Enter here means this step, not the whole form. */
  const onEnter = (run: () => void) => (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!busy) run();
  };

  const shown = problem?.text ?? error;
  return (
    <div className="s-verify">
      <div className="s-verify__row">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          readOnly={waiting || verified}
          disabled={verified}
          aria-invalid={!waiting && shown ? true : undefined}
          onKeyDown={onEnter(() => !waiting && void send())}
          onChange={e => {
            setProblem(null);
            onEmail(e.target.value);
          }}
        />
        {verified ? (
          <span className="s-verify__done" role="status">
            <Icon name="check" />
            Verified
          </span>
        ) : waiting ? (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setCode('');
              setProblem(null);
              onSent(null);
            }}
          >
            Change
          </Button>
        ) : (
          <Button type="button" busy={busy} onClick={() => void send()}>
            Verify
          </Button>
        )}
      </div>
      {waiting && (
        <>
          <div className="s-verify__row">
            <TextField
              label="Code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={10}
              autoFocus
              value={code}
              aria-invalid={shown ? true : undefined}
              onKeyDown={onEnter(() => void check())}
              onChange={e => {
                setProblem(null);
                setCode(e.target.value.replace(/\D/g, ''));
              }}
            />
            <Button type="button" busy={busy} onClick={() => void check()}>
              Confirm
            </Button>
          </div>
          <p className="hint">We sent a code to {sentTo}.</p>
        </>
      )}
      {shown && (
        <p className="field__help" data-error role="alert">
          {shown}{' '}
          {problem?.inUse && onLogIn && (
            <button type="button" className="a-textbtn" onClick={onLogIn}>
              Log in
            </button>
          )}
        </p>
      )}
      {waiting && (
        <div className="s-verify__again">
          <ResendButton onResend={() => resendSponsorCode(sentTo)} />
        </div>
      )}
    </div>
  );
}
