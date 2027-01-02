import { EMPTY_COMPANY, type CompanyForm } from './company';

/**
 * What has been typed while signing up. Confirming the email signs the person in, and App then
 * mounts the page again for the new session; kept outside it, nothing typed is lost. In memory
 * only, because it holds a password.
 */
type Draft = {
  email: string;
  /** A code was sent to this address. */
  sentTo: string | null;
  password: string;
  repeat: string;
  form: CompanyForm;
  logo: File | null;
};

const EMPTY: Draft = { email: '', sentTo: null, password: '', repeat: '', form: EMPTY_COMPANY, logo: null };

let draft = EMPTY;
export const readDraft = () => draft;
export const keepDraft = (change: Partial<Draft>) => {
  draft = { ...draft, ...change };
};
export const clearDraft = () => {
  draft = EMPTY;
};
