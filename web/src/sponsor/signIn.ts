import type { AuthError } from '@supabase/supabase-js';
import { isWeakPasswordError, WEAK_PASSWORD_MESSAGE } from '@shared/services/passwordPolicy';
import { isTransportFailure } from '../auth/signIn';
import { studioUrl } from '../basePath';
import { supabase } from '../supabase';

/** In the login's metadata: this person came to advertise, so never ask them for a username. */
const SPONSOR_MARK = 'sponsor_sign_up';
export const cameToAdvertise = (user: { user_metadata?: Record<string, unknown> }) =>
  user.user_metadata?.[SPONSOR_MARK] === true;

const IN_USE = 'This email already has a Livil login. Log in, or use a different email for your sponsor account.';

function words(error: AuthError): string {
  if (isTransportFailure(error)) return 'We could not reach Livil. Check your connection and try again.';
  if (isWeakPasswordError(error)) return WEAK_PASSWORD_MESSAGE;
  if (/rate limit|too many/i.test(error.message)) return 'Too many attempts. Wait a minute and try again.';
  if (/already registered|already exists/i.test(error.message)) return IN_USE;
  if (/invalid login credentials/i.test(error.message)) return 'That email and password do not match an account.';
  if (/email not confirmed/i.test(error.message)) return 'Confirm your email first. The link is in your inbox.';
  console.error('[sponsor auth]', error);
  return 'Something went wrong. Nothing was changed. Try again in a moment.';
}

/** The words to show, or null when it worked. */
export async function logInSponsor(email: string, password: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  return error ? words(error) : null;
}

/** Only makes the login: the company details come after the email is confirmed. */
export async function signUpSponsor(
  email: string,
  password: string,
): Promise<{ problem: string } | { confirm: boolean }> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: studioUrl('/sponsor'), data: { [SPONSOR_MARK]: true } },
  });
  if (error) return { problem: words(error) };
  // An email that is already in use answers as if it worked, and sends nothing.
  if (data.user?.identities?.length === 0) return { problem: IN_USE };
  return { confirm: data.session === null };
}

export async function resendSponsorConfirmation(email: string): Promise<void> {
  await supabase.auth.resend({
    type: 'signup',
    email: email.trim(),
    options: { emailRedirectTo: studioUrl('/sponsor') },
  });
}
