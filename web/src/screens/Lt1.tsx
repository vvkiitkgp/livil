/**
 * /studio/lt1: add and delete the test profiles and songs on LT1 (ADR-0038).
 *
 * Shown before the dashboard's own sign-in, because it has its own: the people using it need
 * an LT1 login, not a Livil account. Everything goes through data/lt1.ts, which can only
 * reach LT1, so this page is harmless on livil-music.com.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ModalLayer } from '../components/ModalLayer';
import { PasswordField, TextArea, TextField } from '../components/TextField';
import {
  addSong, deletePerson, deleteSong, explain, IMAGE_ACCEPT, imageProblem, isVideo, listPeople, lt1,
  renameSong, savePerson, setCover, setPhoto, SONG_ACCEPT, songProblem, type Lt1Person, type Lt1Song,
} from '../data/lt1';
import './lt1.css';

type Sending = { key: string; name: string; part: number; state: string; failed?: boolean };
type Open =
  | { kind: 'person'; person: Lt1Person | null }
  | { kind: 'rename'; person: Lt1Person; song: Lt1Song }
  | { kind: 'delete-person'; person: Lt1Person }
  | { kind: 'delete-song'; song: Lt1Song };

const count = (n: number) => (n === 1 ? '1 song' : `${n} songs`);

export function Lt1() {
  const [people, setPeople] = useState<Lt1Person[] | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  /** Uploads by person, so leaving a profile and coming back still shows its uploads. */
  const [sending, setSending] = useState<Record<string, Sending[]>>({});
  const uploading = Object.values(sending).flat().some(s => !s.failed);

  const reload = useCallback(async () => setPeople(await listPeople()), []);

  useEffect(() => {
    void lt1.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
    const { data } = lt1.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session) { setSignedIn(false); setPeople(null); setSelected(null); }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (signedIn) reload().catch(e => setNote({ text: explain(e), bad: true }));
  }, [signedIn, reload]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), note.bad ? 8000 : 3000);
    return () => clearTimeout(t);
  }, [note]);

  // Closing the tab halfway would lose the upload.
  useEffect(() => {
    if (!uploading) return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stop);
    return () => window.removeEventListener('beforeunload', stop);
  }, [uploading]);

  // A file dropped beside the box would otherwise replace the page.
  useEffect(() => {
    const stop = (e: DragEvent) => e.preventDefault();
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => { window.removeEventListener('dragover', stop); window.removeEventListener('drop', stop); };
  }, []);

  /** Runs one change, then shows LT1's own list again. True when it worked. */
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      await reload();
      setOpen(null);
      setNote({ text: done });
    } catch (e) {
      setNote({ text: explain(e), bad: true });
    } finally {
      setBusy(false);
    }
  };

  const sendSongs = async (person: Lt1Person, files: File[]) => {
    const patch = (key: string, change: Partial<Sending>) =>
      setSending(all => ({ ...all, [person.id]: (all[person.id] ?? []).map(s => (s.key === key ? { ...s, ...change } : s)) }));
    const jobs = files.map(file => ({ key: crypto.randomUUID(), file }));
    // Earlier failures are cleared by the next try.
    setSending(all => ({
      ...all,
      [person.id]: [...(all[person.id] ?? []).filter(s => !s.failed), ...jobs.map(j => ({ key: j.key, name: j.file.name, part: 0, state: 'Waiting' }))],
    }));
    let added = 0;
    for (const { key, file } of jobs) {
      try {
        const problem = songProblem(file);
        if (problem) throw new Error(problem);
        patch(key, { state: 'Uploading' });
        await addSong(person, file, part => patch(key, { part }));
        added += 1;
        await reload().catch(() => {});
        setSending(all => ({ ...all, [person.id]: (all[person.id] ?? []).filter(s => s.key !== key) }));
      } catch (e) {
        patch(key, { state: explain(e), failed: true });
      }
    }
    const failed = jobs.length - added;
    setNote({ text: `${count(added)} added${failed ? `, ${failed} not added` : ''}`, bad: failed > 0 });
  };

  const pickImage = (file: File, work: () => Promise<unknown>, done: string) => {
    const problem = imageProblem(file);
    if (problem) setNote({ text: problem, bad: true });
    else void run(work, done);
  };

  if (signedIn === null) return <main className="auth bg-stage" aria-busy="true" />;
  const person = people?.find(p => p.id === selected);

  return (
    <div className="lt1">
      <header className="lt1__top">
        <strong>LIVIL</strong><span className="lt1__badge">LT1</span><span className="hint">Test profiles</span>
        {signedIn && <Button variant="ghost" size="sm" onClick={() => void lt1.auth.signOut({ scope: 'local' })}>Sign out</Button>}
      </header>
      <main className="lt1__main">
        {!signedIn ? (
          <SignIn onSignedIn={list => { setPeople(list); setSignedIn(true); }} />
        ) : !people ? (
          <div className="lt1__row"><p className="hint">{note?.bad ? 'LT1 did not answer.' : 'Loading…'}</p>
            {note?.bad && <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>Try again</Button>}</div>
        ) : person ? (
          <Person
            person={person}
            busy={busy}
            sending={sending[person.id] ?? []}
            onBack={() => setSelected(null)}
            onOpen={setOpen}
            onSongs={files => void sendSongs(person, files)}
            onPhoto={f => pickImage(f, () => setPhoto(person, f), 'Photo saved')}
            onCover={(s, f) => pickImage(f, () => setCover(person, s, f), 'Cover saved')}
          />
        ) : (
          <>
            <div className="lt1__row">
              <h1 className="lt1__title">Profiles</h1>
              <Button onClick={() => setOpen({ kind: 'person', person: null })}>New profile</Button>
            </div>
            <div className="lt1__grid">
              {people.map(p => (
                <button key={p.id} type="button" className="lt1__person" onClick={() => { setSelected(p.id); window.scrollTo(0, 0); }}>
                  <Avatar url={p.photo} name={p.name} size={76} />
                  <span>{p.name || p.username}</span>
                  <span className="hint">{count(p.songs.length)}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </main>

      {open?.kind === 'person' && (
        <FormDialog
          title={open.person ? 'Edit profile' : 'New profile'}
          action={open.person ? 'Save' : 'Create'}
          field="Name" value={open.person?.name ?? ''} max={80}
          bio={open.person ? open.person.bio ?? '' : 'Test account, not the real artist.'}
          busy={busy} onClose={() => setOpen(null)}
          onSubmit={(name, bio) => void run(async () => setSelected(await savePerson(open.person, name, bio)),
            open.person ? 'Saved' : 'Profile created. Add a photo and songs.')}
        />
      )}
      {open?.kind === 'rename' && (
        <FormDialog title="Rename song" action="Save" field="Title" value={open.song.title} max={120}
          busy={busy} onClose={() => setOpen(null)}
          onSubmit={title => void run(() => renameSong(open.person, open.song, title), 'Saved')} />
      )}
      {open?.kind === 'delete-song' && (
        <ConfirmDialog title={`Delete "${open.song.title}"?`} body="The song, its post, and its likes and comments are removed from LT1."
          confirmLabel="Delete" destructive busy={busy} onCancel={() => setOpen(null)}
          onConfirm={() => void run(() => deleteSong(open.song), 'Song deleted')} />
      )}
      {open?.kind === 'delete-person' && (
        <ConfirmDialog title={`Delete ${open.person.name || open.person.username}?`}
          body={`The profile and its ${count(open.person.songs.length)} are removed from LT1. This cannot be undone.`}
          confirmLabel="Delete" destructive busy={busy} onCancel={() => setOpen(null)}
          onConfirm={() => void run(async () => { await deletePerson(open.person); setSelected(null); }, 'Profile deleted')} />
      )}
      <div role="status" aria-live="polite">{note && <p className={note.bad ? 'lt1__note lt1__note--bad' : 'lt1__note'}>{note.text}</p>}</div>
    </div>
  );
}

function SignIn({ onSignedIn }: { onSignedIn: (people: Lt1Person[]) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error: refused } = await lt1.auth.signInWithPassword({ email: email.trim(), password });
      if (refused) throw refused;
      // An artist's login is real, but LT1 refuses it here. Don't leave it signed in.
      const people = await listPeople().catch(async err => { await lt1.auth.signOut({ scope: 'local' }); throw err; });
      onSignedIn(people);
    } catch (err) {
      setError(explain(err));
      setBusy(false);
    }
  };
  return (
    <form className="lt1__signin" onSubmit={e => void submit(e)}>
      <h1 className="lt1__title">Sign in to LT1</h1>
      <p className="hint">Use your LT1 login, not your real Livil account.</p>
      <TextField label="Email" type="email" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} />
      <PasswordField label="Password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
      {error && <p className="lt1__error" role="alert">{error}</p>}
      <Button type="submit" size="lg" busy={busy}>Sign in</Button>
    </form>
  );
}

function FormDialog({ title, action, field, value, max, bio, busy, onClose, onSubmit }: {
  title: string; action: string; field: string; value: string; max: number; bio?: string; busy: boolean;
  onClose: () => void; onSubmit: (text: string, bio: string) => void;
}) {
  const [text, setText] = useState(value);
  const [about, setAbout] = useState(bio ?? '');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);
  return (
    <ModalLayer>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <form className="modal__panel confirm" onSubmit={e => { e.preventDefault(); if (text.trim()) onSubmit(text, about); }}>
          <h3 className="confirm__title display">{title}</h3>
          <TextField label={field} required autoFocus maxLength={max} value={text} onChange={e => setText(e.target.value)} />
          {bio !== undefined && <TextArea label="Bio" rows={3} maxLength={500} value={about} onChange={e => setAbout(e.target.value)} />}
          <div className="filerow confirm__actions">
            <Button type="submit" busy={busy}>{action}</Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
          </div>
        </form>
      </div>
    </ModalLayer>
  );
}

/** A real button that opens the file picker, so it works from the keyboard too. */
function FileButton({ label, name, accept, multiple, className, disabled, onFiles, children }: {
  label: string; name?: string; accept: string; multiple?: boolean; className: string; disabled?: boolean;
  onFiles: (files: File[]) => void; children?: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} disabled={disabled} aria-label={name} onClick={() => input.current?.click()}>{children ?? label}</button>
      <input ref={input} type="file" hidden accept={accept} multiple={multiple} data-pick={name ?? label}
        onChange={e => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) onFiles(files); }} />
    </>
  );
}

function Person({ person, busy, sending, onBack, onOpen, onSongs, onPhoto, onCover }: {
  person: Lt1Person; busy: boolean; sending: Sending[]; onBack: () => void; onOpen: (o: Open) => void;
  onSongs: (files: File[]) => void; onPhoto: (file: File) => void; onCover: (song: Lt1Song, file: File) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" onClick={onBack}>← All profiles</Button>
      <div className="lt1__row">
        <Avatar url={person.photo} name={person.name} size={76} />
        <div className="lt1__grow">
          <h1 className="lt1__title">{person.name || person.username}</h1>
          <p className="hint">@{person.username} · signs in as {person.email}</p>
        </div>
      </div>
      {person.bio && <p className="hint lt1__bio">{person.bio}</p>}
      <div className="lt1__row lt1__row--start">
        <FileButton label={person.photo ? 'Change photo' : 'Add photo'} accept={IMAGE_ACCEPT} disabled={busy}
          className="btn btn--secondary btn--md" onFiles={([f]) => onPhoto(f)} />
        <Button variant="secondary" onClick={() => onOpen({ kind: 'person', person })}>Edit</Button>
        {!person.fixed && <Button variant="ghost" onClick={() => onOpen({ kind: 'delete-person', person })}>Delete profile</Button>}
      </div>
      <div className={over ? 'lt1__drop lt1__drop--over' : 'lt1__drop'}
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); onSongs([...e.dataTransfer.files]); }}>
        <FileButton label="Add songs" accept={SONG_ACCEPT} multiple className="btn btn--primary btn--lg" onFiles={onSongs} />
        <p className="hint">or drop files here. The file name becomes the title. Up to 50 MB each.</p>
      </div>
      {sending.map(s => (
        <div key={s.key} className="lt1__song">
          <strong>{s.name}</strong> <span className={s.failed ? 'lt1__error' : 'hint'}>{s.state}</span>
          {!s.failed && <div className="lt1__bar"><i style={{ width: `${s.part * 100}%` }} /></div>}
        </div>
      ))}
      {person.songs.map(s => (
        <div key={s.id} className="lt1__song">
          <div className="lt1__row">
            <FileButton label="Add cover" name={`Cover for ${s.title}`} accept={IMAGE_ACCEPT} disabled={busy} className="lt1__cover" onFiles={([f]) => onCover(s, f)}>
              {s.cover ? <img src={s.cover} alt="" /> : 'Add cover'}
            </FileButton>
            <strong className="lt1__grow">{s.title}</strong>
            <Button size="sm" variant="ghost" aria-label={`Rename ${s.title}`} onClick={() => onOpen({ kind: 'rename', person, song: s })}>Rename</Button>
            <Button size="sm" variant="ghost" aria-label={`Delete ${s.title}`} onClick={() => onOpen({ kind: 'delete-song', song: s })}>Delete</Button>
          </div>
          {isVideo(s.url) ? <video controls preload="none" src={s.url} /> : <audio controls preload="none" src={s.url} />}
        </div>
      ))}
    </>
  );
}
