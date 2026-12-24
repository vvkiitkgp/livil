/** One song on /studio/lt1: its cover, title and collaborators. Used for new songs and for editing. */
import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { TextField } from '../components/TextField';
import { AI_ROLES } from '@shared/constants/roles';
import { DEFAULT_ROLE, IMAGE_ACCEPT, LT1_ROLES, type Lt1Credit, type Lt1Person, type SongDetails } from '../data/lt1';
import { FileButton } from './Lt1FileButton';

/** Why the song cannot be saved yet, or null. */
export function detailsProblem(d: SongDetails): string | null {
  if (!d.title.trim()) return 'Give it a title';
  if (d.credits.some(c => !c.person && !c.name.trim())) return 'Name every collaborator';
  if (d.credits.some(c => !c.role.trim())) return 'Pick a role for the uploader and every collaborator';
  return null;
}

export function SongForm({ uploader, label, details, savedCover, people, roles, disabled, onChange, onCover, onCreateProfile, onRole }: {
  /** Always the first credit. It can change role but not be removed. */
  uploader: Lt1Person;
  /** Tells the songs apart for screen readers when several are open. */
  label: string;
  details: SongDetails;
  savedCover: string | null;
  people: Lt1Person[];
  roles: string[];
  disabled: boolean;
  onChange: (details: SongDetails) => void;
  onCover: (file: File) => void;
  onCreateProfile: (name: string) => void;
  /** A role was picked, so the same artist's other songs can take it too. */
  onRole?: (credit: Lt1Credit) => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!details.cover) { setPreview(null); return; }
    const url = URL.createObjectURL(details.cover);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [details.cover]);
  const cover = preview ?? savedCover;
  const setCredits = (credits: Lt1Credit[]) => onChange({ ...details, credits });

  return (
    <fieldset className="lt1__form" disabled={disabled}>
      <div className="lt1__row lt1__row--top">
        <FileButton label="Add cover" name={`Cover for ${label}`} accept={IMAGE_ACCEPT} className="lt1__cover lt1__cover--big" onFiles={([f]) => onCover(f)}>
          {cover ? <img src={cover} alt="" /> : 'Add cover'}
        </FileButton>
        <div className="lt1__grow">
          <TextField label="Song name" maxLength={120} value={details.title} onChange={e => onChange({ ...details, title: e.target.value })} />
        </div>
      </div>
      <p className="field__label">Uploader and collaborators</p>
      {details.credits.map((credit, i) => (
        <CreditRow key={i} fixed={i === 0 && credit.person === uploader.id} credit={credit} people={people} roles={roles} onCreateProfile={onCreateProfile}
          onChange={next => {
            setCredits(details.credits.map((c, j) => (j === i ? next : c)));
          }}
          onRole={onRole}
          onRemove={() => setCredits(details.credits.filter((_, j) => j !== i))} />
      ))}
      <Button type="button" size="sm" variant="secondary" className="lt1__add"
        onClick={() => setCredits([...details.credits, { person: null, name: '', role: DEFAULT_ROLE }])}>Add collaborator</Button>
    </fieldset>
  );
}

function CreditRow({ fixed, credit, people, roles, onChange, onRole, onRemove, onCreateProfile }: {
  fixed: boolean; credit: Lt1Credit; people: Lt1Person[]; roles: string[]; onChange: (c: Lt1Credit) => void;
  onRole?: (c: Lt1Credit) => void; onRemove: () => void; onCreateProfile: (name: string) => void;
}) {
  const known = [...LT1_ROLES, ...AI_ROLES, ...roles];
  const [typing, setTyping] = useState(false);
  const who = credit.name.trim() || 'collaborator';
  const pickRole = (role: string) => { onChange({ ...credit, role, picked: true }); if (role) onRole?.({ ...credit, role }); };
  return (
    <div className="lt1__credit">
      {fixed ? <span className="lt1__uploader"><strong>{who}</strong><span className="hint">Uploader</span></span> : (
        <select className="field__input" aria-label={`Profile for ${who}`} value={credit.person ?? ''}
          onChange={e => {
            const p = people.find(x => x.id === e.target.value);
            onChange(p ? { ...credit, person: p.id, name: p.name || p.username } : { ...credit, person: null });
          }}>
          <option value="">No profile, name only</option>
          {people.map(p => <option key={p.id} value={p.id}>{p.name || p.username}</option>)}
        </select>
      )}
      {typing ? (
        <input className="field__input" aria-label={`Custom role for ${who}`} placeholder="Type the role" maxLength={40} autoFocus value={credit.role}
          onChange={e => onChange({ ...credit, role: e.target.value, picked: true })}
          onBlur={() => { if (credit.role.trim()) pickRole(credit.role.trim()); else setTyping(false); }} />
      ) : (
        <select className="field__input" aria-label={`Role for ${who}`} value={credit.role} data-empty={!credit.role || undefined}
          onChange={e => { if (e.target.value === '+') { setTyping(true); onChange({ ...credit, role: '' }); } else pickRole(e.target.value); }}>
          <option value="" disabled>Pick a role</option>
          <option value="+">Type a new role…</option>
          {credit.role && !known.includes(credit.role) && <option>{credit.role}</option>}
          {roles.length > 0 && <optgroup label="Your roles">{roles.map(r => <option key={r}>{r}</option>)}</optgroup>}
          <optgroup label="Roles">{LT1_ROLES.map(r => <option key={r}>{r}</option>)}</optgroup>
          <optgroup label="Made with AI">{AI_ROLES.map(r => <option key={r}>{r}</option>)}</optgroup>
        </select>
      )}
      {!fixed && <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${who}`} onClick={onRemove}>Remove</Button>}
      {!credit.person && (
        <div className="lt1__noprofile">
          <input className="field__input" aria-label="Collaborator name" placeholder="Name" maxLength={60} value={credit.name}
            onChange={e => onChange({ ...credit, name: e.target.value })} />
          <Button type="button" size="sm" variant="secondary" disabled={!credit.name.trim()}
            onClick={() => onCreateProfile(credit.name.trim())}>Create profile</Button>
        </div>
      )}
    </div>
  );
}
