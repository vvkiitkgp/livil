/** The pages a sponsor sees before they have an account: log in and sign up. */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Navigate } from 'react-router-dom';
import { PASSWORD_MIN_LENGTH, passwordProblem } from '@shared/services/passwordPolicy';
import { signOut } from '../auth/session';
import { studioPath } from '../basePath';
import { Button } from '../components/Button';
import { Logo } from '../components/Logo';
import { PasswordField, TextField } from '../components/TextField';
import { ButtonLink, Card, EmptyState, LoadingRows, Note } from '../dash/parts';
import { useFeature } from '../data/featureFlags';
import { useDashTheme } from '../dash/theme';
import { errorCode, errorText } from '../sponsorship/errors';
import { registerSponsor, uploadAdFile } from './api';
import { cleanCompany, companyErrors, type CompanyErrors } from './company';
import { CompanyFields } from './CompanyFields';
import { EmailCheck } from './EmailCheck';
import { choosePassword, logInSponsor, needsPassword } from './signIn';
import { clearDraft, keepDraft, readDraft } from './signUpDraft';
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

/** Log in, or make an account. */
export default function SponsorAuth({ onForgotPassword }: { onForgotPassword: () => void }) {
  // Back from the other tab or a failed read in the middle of signing up: carry on there.
  const [signingUp, setSigningUp] = useState(() => readDraft().sentTo !== null);
  if (signingUp) return <SignUpForm session={null} onLogIn={() => setSigningUp(false)} />;
  return <LoginForm onForgotPassword={onForgotPassword} onSignUp={() => setSigningUp(true)} />;
}

function LoginForm({ onForgotPassword, onSignUp }: { onForgotPassword: () => void; onSignUp: () => void }) {
  const [email, setEmail] = useState(() => readDraft().email);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setProblem(null);
    setBusy(true);
    const wrong = await logInSponsor(email, password);
    // Right: there is a session now, and the page changes by itself.
    if (wrong === null) return;
    setProblem(wrong);
    setBusy(false);
  }

  return (
    <AuthFrame small title="Sponsor login" sub="Advertise on songs people are listening to now.">
      <form className="d-card d-stack" onSubmit={submit}>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={e => setEmail(e.target.value)}
        />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={e => setPassword(e.target.value)}
        />
        {problem && <Note tone="bad" title={problem} role="alert" />}
        <Button type="submit" busy={busy}>
          Log in
        </Button>
        <Button type="button" variant="ghost" onClick={onForgotPassword}>
          Forgot your password?
        </Button>
        <div className="divider">
          <span>New here?</span>
        </div>
        <Button type="button" variant="secondary" onClick={onSignUp}>
          Create account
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
  // Mid-way through the form there is no blank page while the answer comes.
  if (started || open === 'yes' || (open === 'waiting' && readDraft().sentTo !== null)) {
    return <SignUpForm {...props} />;
  }
  if (open === 'waiting') return <main className="dash-wait" aria-busy="true" />;
  return (
    <AuthFrame small title="Sponsor accounts are not open yet">
      <section className="d-card d-stack">
        <p>We could not open one for you now. Try again later.</p>
        <div className="d-row">
          {!needsPassword(props.session.user) && (
            <Button onClick={props.onArtist}>Set up an artist account</Button>
          )}
          <Button variant="ghost" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </section>
    </AuthFrame>
  );
}

/**
 * The whole sign-up on one page. Confirming the email signs them in, so this is mounted twice:
 * without a session, then again with one. What was typed is carried over in the draft.
 */
function SignUpForm({
  session,
  onLogIn,
  onArtist,
}: {
  session: Session | null;
  onLogIn?: () => void;
  onArtist?: () => void;
}) {
  const [email, setEmail] = useState(() => session?.user.email ?? readDraft().email);
  const [sentTo, setSentTo] = useState(() => readDraft().sentTo);
  const [password, setPassword] = useState(() => readDraft().password);
  const [repeat, setRepeat] = useState(() => readDraft().repeat);
  const [form, setForm] = useState(() => readDraft().form);
  const [logo, setLogo] = useState(() => readDraft().logo);
  // Fixed for this visit: saving the password changes the session, and the field must not vanish.
  const [choosing] = useState(() => session === null || needsPassword(session.user));
  const savedPassword = useRef<string | null>(null);
  const [errors, setErrors] = useState<CompanyErrors & { email?: string; password?: string; repeat?: string }>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [emailInUse, setEmailInUse] = useState(false);

  useEffect(
    () => keepDraft({ email, sentTo, password, repeat, form, logo }),
    [email, sentTo, password, repeat, form, logo],
  );

  function leave() {
    clearDraft();
    signOut();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = cleanCompany(form);
    const weak = choosing ? passwordProblem(password) : null;
    const wrong = {
      ...companyErrors(clean),
      ...(weak && { password: weak }),
      ...(choosing && repeat !== password && { repeat: 'The two passwords are not the same.' }),
      ...(!session && { email: 'Verify your email first.' }),
    };
    setErrors(wrong);
    setProblem(null);
    if (!session || Object.keys(wrong).length > 0) return;
    setForm(clean);
    setBusy(true);
    let logoPath: string | null = null;
    try {
      // Once: a login without an account can only ever upload three files.
      if (logo) logoPath = await uploadAdFile(session.user.id, logo);
    } catch {
      setProblem('Your logo could not be uploaded. Try again, or remove it and add it later.');
      setBusy(false);
      return;
    }
    // Trying again after a later step failed: the same password would be refused as not new.
    if (choosing && savedPassword.current !== password) {
      const refused = await choosePassword(password);
      if (refused) {
        setProblem(refused);
        setBusy(false);
        return;
      }
      savedPassword.current = password;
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
    <AuthFrame title="Create a sponsor account" sub="Advertise on songs people are listening to now.">
      <form className="d-card d-stack" onSubmit={submit} noValidate>
        <h2 className="s-auth__part">Your login</h2>
        <EmailCheck
          email={email}
          onEmail={setEmail}
          sentTo={sentTo}
          onSent={setSentTo}
          verified={session !== null}
          error={errors.email}
          onLogIn={onLogIn}
        />
        {choosing && (
          <div className="s-form">
            <PasswordField
              label="Password"
              autoComplete="new-password"
              hint={`At least ${PASSWORD_MIN_LENGTH} characters, with a letter and a number.`}
              error={errors.password}
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
            <PasswordField
              label="Confirm password"
              autoComplete="new-password"
              error={errors.repeat}
              value={repeat}
              onChange={e => setRepeat(e.target.value)}
            />
          </div>
        )}
        <h2 className="s-auth__part">Your company</h2>
        <CompanyFields form={form} onChange={setForm} errors={errors} logo={logo} onLogo={setLogo} />
        {problem && (
          <Note tone="bad" title={problem} role="alert">
            {emailInUse && 'Sign out, then create the sponsor account with that other email.'}
          </Note>
        )}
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
        <div className="d-row">
          <Button type="submit" busy={busy}>
            Create account
          </Button>
          {session && (
            <Button type="button" variant="ghost" onClick={leave} disabled={busy}>
              Sign out
            </Button>
          )}
        </div>
      </form>
      {onLogIn && (
        <p className="hint">
          Already have a sponsor account?{' '}
          <button type="button" className="a-textbtn" onClick={onLogIn}>
            Log in
          </button>
        </p>
      )}
      {/* Without a password they could not log in to an artist account again. */}
      {onArtist && !choosing && (
        <p className="hint">
          Here to share your own music?{' '}
          <button type="button" className="a-textbtn" onClick={onArtist}>
            Set up an artist account
          </button>
        </p>
      )}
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
