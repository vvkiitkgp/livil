/** The pages a sponsor sees before they have an account: log in, sign up, company details. */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Navigate } from 'react-router-dom';
import { PASSWORD_MIN_LENGTH, passwordProblem } from '@shared/services/passwordPolicy';
import { signOut } from '../auth/session';
import { studioPath } from '../basePath';
import { Button } from '../components/Button';
import { Logo } from '../components/Logo';
import { ResendButton } from '../components/ResendButton';
import { PasswordField, TextField } from '../components/TextField';
import { ButtonLink, Card, EmptyState, LoadingRows, Note } from '../dash/parts';
import { useFeature } from '../data/featureFlags';
import { useDashTheme } from '../dash/theme';
import { errorCode, errorText } from '../sponsorship/errors';
import { registerSponsor, uploadAdFile } from './api';
import { cleanCompany, companyErrors, EMPTY_COMPANY, type CompanyErrors } from './company';
import { CompanyFields } from './CompanyFields';
import { logInSponsor, resendSponsorConfirmation, signUpSponsor } from './signIn';
import './sponsor.css';

function AuthFrame({
  title,
  sub,
  small,
  children,
}: {
  title: string;
  sub?: ReactNode;
  small?: boolean;
  children: ReactNode;
}) {
  useDashTheme();
  return (
    <main className={small ? 's-auth s-auth--small' : 's-auth'}>
      <div className="d-brand">
        <span className="d-brand__mark">
          <Logo size={26} />
        </span>
        <span>
          Livil
          <small>for sponsors</small>
        </span>
      </div>
      <header>
        <h1>{title}</h1>
        {sub && <p className="hint">{sub}</p>}
      </header>
      {children}
    </main>
  );
}

/** Log in, or make a login. */
export default function SponsorAuth({ onForgotPassword }: { onForgotPassword: () => void }) {
  const [signingUp, setSigningUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const weak = signingUp ? passwordProblem(password) : null;
    setProblem(weak);
    if (weak) return;
    setBusy(true);
    if (signingUp) {
      const made = await signUpSponsor(email, password);
      if ('problem' in made) setProblem(made.problem);
      else if (made.confirm) setConfirm(true);
      // Without a confirmation step there is a session now, and the page changes by itself.
      else return;
    } else {
      const wrong = await logInSponsor(email, password);
      if (wrong === null) return;
      setProblem(wrong);
    }
    setBusy(false);
  }

  const toggle = () => {
    setSigningUp(v => !v);
    setProblem(null);
    setConfirm(false);
  };

  if (confirm) {
    return (
      <AuthFrame small title="Check your email" sub={`We sent a link to ${email.trim()}.`}>
        <section className="d-card d-stack">
          <p>Open it to confirm your email. Then you add your company details.</p>
          <div className="d-row">
            <Button variant="secondary" onClick={toggle}>
              Log in
            </Button>
            <ResendButton onResend={() => resendSponsorConfirmation(email)} />
          </div>
        </section>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      small
      title={signingUp ? 'Create a sponsor account' : 'Sponsor login'}
      sub="Advertise on songs people are listening to now."
    >
      <form className="d-card d-stack" onSubmit={submit}>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          required
          hint={signingUp ? 'Use one that has no Livil account yet.' : undefined}
          value={email}
          onChange={e => setEmail(e.target.value)}
        />
        <PasswordField
          label="Password"
          autoComplete={signingUp ? 'new-password' : 'current-password'}
          required
          hint={signingUp ? `At least ${PASSWORD_MIN_LENGTH} characters, with a letter and a number.` : undefined}
          value={password}
          onChange={e => setPassword(e.target.value)}
        />
        {problem && <Note tone="bad" title={problem} role="alert" />}
        <Button type="submit" busy={busy}>
          {signingUp ? 'Create account' : 'Log in'}
        </Button>
        {signingUp ? (
          <p className="hint">
            By creating an account you agree to our{' '}
            <a href="/terms.html" target="_blank" rel="noopener noreferrer">
              Terms of Service
            </a>{' '}
            and{' '}
            <a href="/privacy-policy.html" target="_blank" rel="noopener noreferrer">
              Privacy Policy
            </a>
            .
          </p>
        ) : (
          <Button type="button" variant="ghost" onClick={onForgotPassword}>
            Forgot your password?
          </Button>
        )}
        <div className="divider">
          <span>{signingUp ? 'Already have an account?' : 'New here?'}</span>
        </div>
        <Button type="button" variant="secondary" onClick={toggle}>
          {signingUp ? 'Log in' : 'Create account'}
        </Button>
      </form>
      <p className="hint">
        Are you an artist? <a href={studioPath('/')}>Artists use a different login.</a>
      </p>
    </AuthFrame>
  );
}

type FinishProps = {
  session: Session;
  /** They want to make music instead: back to choosing a username. */
  onArtist: () => void;
};

/**
 * Is the feature on for this login? Not known for a moment after signing in, so "no" only
 * counts once some time has passed.
 */
function useOpen(): 'yes' | 'no' | 'waiting' {
  const on = useFeature('sponsorships');
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 4000);
    return () => clearTimeout(timer);
  }, []);
  return on ? 'yes' : late ? 'no' : 'waiting';
}

/** Signed in, email confirmed, no company yet. */
export function FinishSponsor(props: FinishProps) {
  useDashTheme();
  const open = useOpen();
  const [started, setStarted] = useState(false);
  // A flag that is read again must not take a half-filled form away.
  useEffect(() => {
    if (open === 'yes') setStarted(true);
  }, [open]);
  if (started || open === 'yes') return <CompanyDetailsForm {...props} />;
  if (open === 'waiting') return <main className="dash-wait" aria-busy="true" />;
  return (
    <AuthFrame small title="Sponsor accounts are not open yet">
      <section className="d-card d-stack">
        <p>We could not open one for you now. Try again later.</p>
        <div className="d-row">
          <Button onClick={props.onArtist}>Set up an artist account</Button>
          <Button variant="ghost" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </section>
    </AuthFrame>
  );
}

function CompanyDetailsForm({ session, onArtist }: FinishProps) {
  const [form, setForm] = useState(EMPTY_COMPANY);
  const [logo, setLogo] = useState<File | null>(null);
  const [errors, setErrors] = useState<CompanyErrors>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [emailInUse, setEmailInUse] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = cleanCompany(form);
    const wrong = companyErrors(clean);
    setErrors(wrong);
    setProblem(null);
    if (Object.keys(wrong).length > 0) return;
    setForm(clean);
    setBusy(true);
    let logoPath: string | null = null;
    try {
      // Last, and once: a login without an account can only ever upload three files.
      if (logo) logoPath = await uploadAdFile(session.user.id, logo);
    } catch {
      setProblem('Your logo could not be uploaded. Try again, or remove it and add it later.');
      setBusy(false);
      return;
    }
    try {
      await registerSponsor({ ...clean, logoPath });
      // Loaded again from the start, because what this login is has changed.
      window.location.replace(studioPath('/sponsor?guide=start'));
    } catch (error) {
      setEmailInUse(errorCode(error) === 'already_on_livil');
      setProblem(errorText(error, 'sponsor'));
      setBusy(false);
    }
  }

  return (
    <AuthFrame title="Your company details" sub="Listeners see your company name on your ads.">
      <form className="d-card d-stack" onSubmit={submit} noValidate>
        <CompanyFields
          form={form}
          onChange={setForm}
          errors={errors}
          email={session.user.email ?? ''}
          logo={logo}
          onLogo={setLogo}
        />
        {problem && (
          <Note tone="bad" title={problem} role="alert">
            {emailInUse && 'Sign out, then create the sponsor account with that other email.'}
          </Note>
        )}
        <div className="d-row">
          <Button type="submit" busy={busy}>
            Create account
          </Button>
          <Button type="button" variant="ghost" onClick={signOut} disabled={busy}>
            Sign out
          </Button>
        </div>
      </form>
      <p className="hint">
        Here to share your own music?{' '}
        <button type="button" className="a-textbtn" onClick={onArtist}>
          Set up an artist account
        </button>
      </p>
    </AuthFrame>
  );
}

/** Someone signed in to their own Livil account opened a sponsor page. Inside the artist frame. */
export function ArtistAtSponsor() {
  const open = useOpen();
  if (open === 'waiting') return <LoadingRows />;
  if (open === 'no') return <Navigate to="/" replace />;
  return (
    <Card>
      <EmptyState
        icon="user"
        title="This is your artist login"
        action={
          <div className="d-row">
            <ButtonLink to="/">Go to my dashboard</ButtonLink>
            <Button onClick={signOut}>Sign out</Button>
          </div>
        }
      >
        A sponsor account needs its own email, one that is not used on Livil yet. Sign out to create
        one.
      </EmptyState>
    </Card>
  );
}
