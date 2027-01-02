import type { SponsorAccount } from './api';
import { cleanLink, isLink, LINK_HINT } from './rules';

export type CompanyForm = { company: string; website: string; contact: string; phone: string; gst: string };
export type CompanyErrors = Partial<Record<keyof CompanyForm, string>>;

export const EMPTY_COMPANY: CompanyForm = { company: '', website: '', contact: '', phone: '', gst: '' };

export const companyOf = (a: SponsorAccount): CompanyForm => ({
  company: a.company_name,
  website: a.website ?? '',
  contact: a.contact_name,
  phone: a.phone ?? '',
  gst: a.gst_number ?? '',
});

/** Spaces off the ends, and a full address for the website. */
export const cleanCompany = (f: CompanyForm): CompanyForm => ({
  company: f.company.trim(),
  website: cleanLink(f.website),
  contact: f.contact.trim(),
  phone: f.phone.trim(),
  gst: f.gst.trim().toUpperCase(),
});

/** `f` has been through `cleanCompany`. */
export function companyErrors(f: CompanyForm): CompanyErrors {
  const errors: CompanyErrors = {};
  if (f.company.length < 2) errors.company = 'Enter your company name.';
  if (f.website && !isLink(f.website)) errors.website = LINK_HINT;
  if (!f.contact) errors.contact = 'Enter a name.';
  const digits = f.phone.replace(/\D/g, '').length;
  if (digits < 10 || digits > 15) errors.phone = 'Enter a phone number with at least 10 digits.';
  return errors;
}
