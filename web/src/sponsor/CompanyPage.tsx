import { useState, type FormEvent } from 'react';
import { Button } from '../components/Button';
import { Note, PageHead } from '../dash/parts';
import { errorText } from '../sponsorship/errors';
import { updateSponsor, uploadAdFile } from './api';
import { cleanCompany, companyErrors, companyOf, type CompanyErrors } from './company';
import { CompanyFields } from './CompanyFields';
import { useSponsor } from './data';

export function CompanyPage() {
  const { account, email, userId, reload } = useSponsor();
  const [form, setForm] = useState(() => companyOf(account));
  const [logo, setLogo] = useState<File | null>(null);
  // Kept here too: if reading the account again fails, the next save must not bring the old one back.
  const [logoPath, setLogoPath] = useState(account.logo_path);
  const [errors, setErrors] = useState<CompanyErrors>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = cleanCompany(form);
    const wrong = companyErrors(clean);
    setErrors(wrong);
    setResult(null);
    if (Object.keys(wrong).length > 0) return;
    setForm(clean);
    setBusy(true);
    try {
      const path = logo ? await uploadAdFile(userId, logo) : logoPath;
      await updateSponsor({ ...clean, logoPath: path });
      setLogoPath(path);
      setLogo(null);
      await reload();
      setResult({ tone: 'good', text: 'Saved' });
    } catch (error) {
      setResult({ tone: 'bad', text: errorText(error, 'sponsor') });
    }
    setBusy(false);
  }

  return (
    <>
      <PageHead title="Company details" sub="Listeners see your company name on your ads." />
      <form className="d-card d-stack s-company" onSubmit={submit} noValidate>
        <CompanyFields
          form={form}
          onChange={next => {
            setForm(next);
            setResult(null);
          }}
          errors={errors}
          email={email}
          logo={logo}
          onLogo={setLogo}
          logoPath={logoPath}
        />
        <p className="hint">Requests you already sent keep the old name and logo.</p>
        {result && <Note tone={result.tone} title={result.text} role={result.tone === 'bad' ? 'alert' : 'status'} />}
        <div>
          <Button type="submit" busy={busy}>
            Save changes
          </Button>
        </div>
      </form>
    </>
  );
}
