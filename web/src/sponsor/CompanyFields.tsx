import { TextField } from '../components/TextField';
import type { CompanyErrors, CompanyForm } from './company';
import { FileField } from './FileField';
import { CompanyMark } from './parts';

/** The same fields at sign-up and in the company details. */
export function CompanyFields({
  form,
  onChange,
  errors,
  email,
  logo,
  onLogo,
  logoPath = null,
}: {
  form: CompanyForm;
  onChange: (form: CompanyForm) => void;
  errors: CompanyErrors;
  /** Their login, which cannot be changed here. Left out where the page shows it already. */
  email?: string;
  logo: File | null;
  onLogo: (file: File | null) => void;
  /** The logo they already have. */
  logoPath?: string | null;
}) {
  const field = (key: keyof CompanyForm) => ({
    value: form[key],
    error: errors[key],
    onChange: (e: { target: { value: string } }) => onChange({ ...form, [key]: e.target.value }),
  });
  return (
    <div className="s-form">
      <TextField
        label="Company name"
        hint="Listeners see this on your ads"
        autoComplete="organization"
        maxLength={80}
        {...field('company')}
      />
      <TextField
        label="Website (optional)"
        type="url"
        inputMode="url"
        autoComplete="url"
        placeholder="https://"
        maxLength={300}
        {...field('website')}
      />
      <div className="s-form__full">
        <FileField
          label="Logo (optional)"
          hint="JPG or PNG. You can crop it to a square next."
          use="picture"
          file={logo}
          onPick={onLogo}
          mark={logoPath ? <CompanyMark name={form.company} path={logoPath} /> : undefined}
        />
      </div>
      <TextField label="Contact person" autoComplete="name" maxLength={80} {...field('contact')} />
      {email !== undefined && (
        <TextField label="Email" type="email" value={email} readOnly disabled hint="Your login" />
      )}
      <TextField label="Phone" type="tel" autoComplete="tel" maxLength={20} {...field('phone')} />
      <TextField
        label="GST number (optional)"
        hint="Leave empty if you do not have one"
        autoComplete="off"
        maxLength={20}
        {...field('gst')}
      />
    </div>
  );
}
