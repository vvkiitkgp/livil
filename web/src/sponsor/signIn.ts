import type { AuthError } from '@supabase/supabase-js';
import { isWeakPasswordError, WEAK_PASSWORD_MESSAGE } from '@shared/services/passwordPolicy';
import { isTransportFailure } from '../auth/signIn';
import { studioUrl } from '../basePath';
import { supabase } from '../supabase';

/** In the login's metadata: this person came to advertise, so never ask them for a username. */
const SPONSOR_MARK = 'sponsor_sign_up';
export const cameToAdvertise = (user: { user_metadata?: Record<string, unknown> }) =>
  user.user_metadata?.[SPONSOR_MARK] === true;

/** Also in the metadata: the email is confirmed but they have not chosen a password yet. */
const NO_PASSWORD_MARK = 'sponsor_needs_password';
export const needsPassword = (user: { user_metadata?: Record<string, unknown> }) =>
  user.user_metadata?.[NO_PASSWORD_MARK] === true;

const IN_USE = 'This email already has a Livil login. Log in, or use a different email for your sponsor account.';

function words(error: AuthError): string {
  if (isTransportFailure(error)) return 'We could not reach Livil. Check your connection and try again.';
  if (isWeakPasswordError(error)) return WEAK_PASSWORD_MESSAGE;
  if (/rate limit|too many/i.test(error.message)) return 'Too many attempts. Wait a minute and try again.';
  if (/already registered|already exists/i.test(error.message)) return IN_USE;
  if (/invalid login credentials/i.test(error.message)) return 'That email and password do not match an account.';
  if (/email not confirmed/i.test(error.message)) return 'Confirm your email first. Press Create account and verify it again.';
  if (/expired|invalid/i.test(error.message) && error.code === 'otp_expired') {
    return 'That code is not right, or it is too old. Check it, or send a new one.';
  }
  console.error('[sponsor auth]', error);
  return 'Something went wrong. Nothing was changed. Try again in a moment.';
}

/** The words to show, or null when it worked. */
export async function logInSponsor(email: string, password: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  return error ? words(error) : null;
}

/**
 * Makes the login and emails a code. Supabase wants a password now, before the form is filled
 * in, so it gets a random one that nobody knows; `choosePassword` replaces it.
 */
export async function sendEmailCode(
  email: string,
): Promise<{ problem: string; inUse?: boolean } | { signedIn: true } | { sent: true }> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password: `Aa1!${crypto.randomUUID()}`,
    options: {
      emailRedirectTo: studioUrl('/sponsor'),
      data: { [SPONSOR_MARK]: true, [NO_PASSWORD_MARK]: true },
    },
  });
  if (error) {
    const problem = words(error);
    return { problem, inUse: problem === IN_USE };
  }
  // An email that is already in use answers as if it worked, and sends nothing.
  if (data.user?.identities?.length === 0) return { problem: IN_USE, inUse: true };
  return data.session ? { signedIn: true } : { sent: true };
}

/** Signs them in when the code is right. The words to show, or null when it worked. */
export async function checkEmailCode(email: string, code: string): Promise<string | null> {
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
  return error ? words(error) : null;
}

/** The words to show, or null when it worked. */
export async function choosePassword(password: string): Promise<string | null> {
  const { error } = await supabase.auth.updateUser({ password, data: { [NO_PASSWORD_MARK]: null } });
  return error ? words(error) : null;
}

export async function resendSponsorCode(email: string): Promise<void> {
  await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: studioUrl('/sponsor') },
  });
}
