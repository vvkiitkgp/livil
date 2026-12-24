/**
 * /studio/lt1: add and delete the test profiles and songs on LT1 (ADR-0038).
 *
 * Shown before the dashboard's own sign-in, because it has its own: the people using it need
 * an LT1 login, not a Livil account. Everything goes through data/lt1.ts, which can only
 * reach LT1, so this page is harmless on livil-music.com.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ModalLayer } from '../components/ModalLayer';
import { PasswordField, TextArea, TextField } from '../components/TextField';
import {
  addSong, DEFAULT_ROLE, deletePerson, deleteSong, explain, IMAGE_ACCEPT, imageProblem, isVideo, listPeople, listRoles, lt1,
  savePerson, setPhoto, SONG_ACCEPT, songProblem, titleFromFile, updateSong, withUploader,
  type Lt1Credit, type Lt1Person, type Lt1Song, type SongDetails,
} from '../data/lt1';
import { nameKey, readSongTags } from '../upload/songTags';
import { FileButton } from './Lt1FileButton';
import { detailsProblem, SongForm } from './Lt1SongForm';
import { SongsPanel, UploadForDialog } from './Lt1Songs';
import './lt1.css';

/** A song picked but not on LT1 yet. */
type Draft = SongDetails & {
  key: string; file: File; seconds: number | null;
  state: 'reading' | 'ready' | 'sending' | 'refused'; part: number; error?: string;
};
type Open =
  | { kind: 'person'; person: Lt1Person | null }
  | { kind: 'upload'; files: File[] }
  | { kind: 'delete-person'; person: Lt1Person }
  | { kind: 'delete-song'; song: Lt1Song };

const count = (n: number) => (n === 1 ? '1 song' : `${n} songs`);
const byName = (people: Lt1Person[], name: string) => people.find(p => nameKey(p.name ?? '') === nameKey(name));

/** The uploader, then the file's other artists, tied to the profiles that already exist. */
function creditsFor(artists: string[], owner: Lt1Person, people: Lt1Person[]): Lt1Credit[] {
  const credits = artists.map(name => {
    const p = byName([owner, ...people], name);
    return { person: p?.id ?? null, name: p?.name || name, role: DEFAULT_ROLE };
  });
  return withUploader(credits, owner);
}

export function Lt1() {
  const [people, setPeople] = useState<Lt1Person[] | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  /** The song to open for editing on the selected profile. */
  const [editSong, setEditSong] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  /** By person, so leaving a profile and coming back still shows its songs. */
  const [drafts, setDrafts] = useState<Record<string, Draft[]>>({});
  const [roles, setRoles] = useState<string[]>([]);
  const waiting = Object.values(drafts).flat().some(d => d.state !== 'refused');

  const reload = useCallback(async () => {
    const [list, used] = await Promise.all([listPeople(), listRoles()]);
    setPeople(list);
    setRoles(used);
  }, []);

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

  // Closing the tab would lose the songs not added yet.
  useEffect(() => {
    if (!waiting) return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stop);
    return () => window.removeEventListener('beforeunload', stop);
  }, [waiting]);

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
      return true;
    } catch (e) {
      setNote({ text: explain(e), bad: true });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const patchDraft = (personId: string, key: string, change: Partial<Draft>) =>
    setDrafts(all => ({ ...all, [personId]: (all[personId] ?? []).map(d => (d.key === key ? { ...d, ...change } : d)) }));

  /** Reads each file's own details into a form. Nothing is sent yet. */
  const pickSongs = async (person: Lt1Person, files: File[]) => {
    const added: Draft[] = files.map(file => {
      const error = songProblem(file) ?? undefined;
      return { key: crypto.randomUUID(), file, seconds: null, state: error ? 'refused' : 'reading', part: 0, error, title: titleFromFile(file.name), credits: [], cover: null };
    });
    setDrafts(all => ({ ...all, [person.id]: [...(all[person.id] ?? []).filter(d => d.state !== 'refused'), ...added] }));
    for (const d of added.filter(x => x.state === 'reading')) {
      const tags = await readSongTags(d.file, (people ?? []).map(p => p.name ?? ''));
      patchDraft(person.id, d.key, {
        state: 'ready', title: tags.title ?? d.title, seconds: tags.seconds, credits: creditsFor(tags.artists, person, people ?? []),
        cover: tags.cover && !imageProblem(tags.cover) ? tags.cover : null,
      });
    }
  };

  const sendDrafts = async (person: Lt1Person, list: Draft[]) => {
    let added = 0;
    list.forEach(d => patchDraft(person.id, d.key, { state: 'sending', part: 0, error: undefined }));
    for (const d of list) {
      try {
        await addSong(person, d.file, d, d.seconds, part => patchDraft(person.id, d.key, { part }));
        added += 1;
        await reload().catch(() => {});
        setDrafts(all => ({ ...all, [person.id]: (all[person.id] ?? []).filter(x => x.key !== d.key) }));
      } catch (e) {
        patchDraft(person.id, d.key, { state: 'ready', error: explain(e) });
      }
    }
    const failed = list.length - added;
    setNote({ text: `${count(added)} added${failed ? `, ${failed} not added` : ''}`, bad: failed > 0 });
  };

  /** Ties every waiting collaborator of that name to the new profile. */
  const createProfile = async (name: string): Promise<string | null> => {
    let id: string | null = null;
    await run(async () => {
      id = await savePerson(null, name, 'Test account, not the real artist.');
      const link = (c: Lt1Credit) => (!c.person && nameKey(c.name) === nameKey(name) ? { ...c, person: id } : c);
      setDrafts(all => Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.map(d => ({ ...d, credits: d.credits.map(link) }))])));
    }, `Profile created for ${name}`);
    return id;
  };

  /** Gives the same artist's role to their other waiting songs, unless one was picked there. */
  const spreadRole = (personId: string, from: Lt1Credit) => {
    const same = (c: Lt1Credit) => (from.person ? c.person === from.person : !c.person && nameKey(c.name) === nameKey(from.name));
    setDrafts(all => ({
      ...all,
      [personId]: (all[personId] ?? []).map(d => (d.state === 'sending' || d.credits.some(c => same(c) && c.picked) ? d
        : { ...d, credits: d.credits.map(c => (same(c) ? { ...c, role: from.role } : c)) })),
    }));
  };

  const show = (p: Lt1Person, songId: string | null = null) => {
    setSelected(p.id);
    setEditSong(songId);
    window.scrollTo(0, 0);
  };
  const closeOpen = useCallback(() => setOpen(null), []);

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
      <main className={signedIn && people && !person ? 'lt1__main lt1__main--wide' : 'lt1__main'}>
        {!signedIn ? (
          <SignIn onSignedIn={list => { setPeople(list); setSignedIn(true); }} />
        ) : !people ? (
          <div className="lt1__row"><p className="hint">{note?.bad ? 'LT1 did not answer.' : 'Loading…'}</p>
            {note?.bad && <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>Try again</Button>}</div>
        ) : person ? (
          <Person
            key={person.id}
            editFirst={editSong}
            person={person}
            people={people}
            roles={roles}
            busy={busy}
            drafts={drafts[person.id] ?? []}
            onBack={() => setSelected(null)}
            onOpen={setOpen}
            onSongs={files => void pickSongs(person, files)}
            onDraft={(key, change) => patchDraft(person.id, key, change)}
            onDropDraft={key => setDrafts(all => ({ ...all, [person.id]: (all[person.id] ?? []).filter(d => d.key !== key) }))}
            onSend={list => void sendDrafts(person, list)}
            onRole={c => spreadRole(person.id, c)}
            onCreateProfile={createProfile}
            onSave={(song, details) => run(() => updateSong(person, song, details), 'Saved')}
            onNote={text => setNote({ text, bad: true })}
            onPhoto={f => pickImage(f, () => setPhoto(person, f), 'Photo saved')}
          />
        ) : (
          <div className="lt1__home">
            <div className="lt1__profiles">
              <a className="lt1__jump" href="#lt1-songs">All songs ({people.reduce((n, p) => n + p.songs.length, 0)}) ↓</a>
              <div className="lt1__row">
                <h1 className="lt1__title">Profiles</h1>
                <Button onClick={() => setOpen({ kind: 'person', person: null })}>New profile</Button>
              </div>
              <div className="lt1__grid">
                {people.map(p => (
                  <button key={p.id} type="button" className="lt1__person" onClick={() => show(p)}>
                    <Avatar url={p.photo} name={p.name} size={76} />
                    <span>{p.name || p.username}</span>
                    <span className="hint">{count(p.songs.length)}</span>
                  </button>
                ))}
              </div>
            </div>
            <SongsPanel people={people} onUpload={files => setOpen({ kind: 'upload', files })} onPerson={p => show(p)}
              onEdit={(p, song) => show(p, song.id)} onDelete={song => setOpen({ kind: 'delete-song', song })} />
          </div>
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
      {open?.kind === 'upload' && people && (
        <UploadForDialog files={open.files} people={people} onClose={closeOpen}
          onPick={p => { setOpen(null); show(p); void pickSongs(p, open.files); }} />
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

function Person({ person, editFirst, people, roles, busy, drafts, onBack, onOpen, onSongs, onPhoto, onDraft, onDropDraft, onSend, onRole, onCreateProfile, onSave, onNote }: {
  person: Lt1Person; editFirst: string | null; people: Lt1Person[]; roles: string[]; busy: boolean; drafts: Draft[];
  onBack: () => void; onOpen: (o: Open) => void; onSongs: (files: File[]) => void; onPhoto: (file: File) => void;
  onDraft: (key: string, change: Partial<Draft>) => void; onDropDraft: (key: string) => void; onSend: (drafts: Draft[]) => void;
  onRole: (credit: Lt1Credit) => void; onCreateProfile: (name: string) => Promise<string | null>;
  onSave: (song: Lt1Song, details: SongDetails) => Promise<boolean>; onNote: (text: string) => void;
}) {
  const [over, setOver] = useState(false);
  const [editing, setEditing] = useState<string | null>(editFirst);
  useEffect(() => {
    if (editFirst) document.getElementById(`song-${editFirst}`)?.scrollIntoView({ block: 'start' });
  }, [editFirst]);
  const ready = drafts.filter(d => d.state === 'ready');
  const complete = ready.filter(d => !detailsProblem(d));
  const sending = drafts.some(d => d.state === 'sending');
  const takeImage = (file: File, apply: (f: File) => void) => {
    const problem = imageProblem(file);
    if (problem) onNote(problem); else apply(file);
  };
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
        <p className="hint">or drop files here. The song name, artists and cover are read from each file. Up to 50 MB each.</p>
      </div>

      {drafts.map(d => (
        <div key={d.key} className="lt1__song">
          <div className="lt1__row">
            <span className="hint lt1__grow">{d.file.name}{d.state === 'reading' && ' · Reading…'}{d.state === 'sending' && ' · Uploading…'}</span>
            {d.state !== 'sending' && <Button size="sm" variant="ghost" aria-label={`Discard ${d.file.name}`} onClick={() => onDropDraft(d.key)}>Discard</Button>}
          </div>
          {d.error && <p className="lt1__error" role="alert">{d.error}</p>}
          {(d.state === 'ready' || d.state === 'sending') && (
            <SongForm uploader={person} label={d.file.name} details={d} savedCover={null} people={people} roles={roles} disabled={busy || d.state === 'sending'}
              onChange={({ title, credits }) => onDraft(d.key, { title, credits })}
              onCover={f => takeImage(f, cover => onDraft(d.key, { cover }))}
              onRole={onRole} onCreateProfile={name => void onCreateProfile(name)} />
          )}
          {d.state === 'sending' && <div className="lt1__bar"><i style={{ width: `${d.part * 100}%` }} /></div>}
        </div>
      ))}
      {ready.length > 0 && (
        <div className="lt1__send">
          <Button size="lg" disabled={!complete.length || busy || sending} onClick={() => onSend(complete)}>
            {complete.length ? `Add ${count(complete.length)}` : 'Add songs to LT1'}
          </Button>
          {complete.length < ready.length && (
            <span className="hint">{complete.length ? `${count(ready.length - complete.length)} not ready: ` : ''}{detailsProblem(ready.find(d => detailsProblem(d))!)}</span>
          )}
        </div>
      )}

      {person.songs.map(s => (
        <div key={s.id} id={`song-${s.id}`} className="lt1__song">
          {editing === s.id ? (
            <SongEditor person={person} song={s} people={people} roles={roles} busy={busy} onClose={() => setEditing(null)}
              onSave={onSave} onCreateProfile={onCreateProfile} onNote={onNote} takeImage={takeImage} />
          ) : (
            <>
              <div className="lt1__row">
                <span className="lt1__cover">{s.cover ? <img src={s.cover} alt="" /> : '♪'}</span>
                <div className="lt1__grow">
                  <strong>{s.title}</strong>
                  <p className="hint">{s.credits.length ? s.credits.map(c => `${c.name} (${c.role})`).join(', ') : 'No collaborators yet'}</p>
                  {!s.credits.some(c => c.person === person.id) && <p className="lt1__missing">Uploader has no role yet. Press Edit to pick one.</p>}
                </div>
                <Button size="sm" variant="ghost" aria-label={`Edit ${s.title}`} onClick={() => setEditing(s.id)}>Edit</Button>
                <Button size="sm" variant="ghost" aria-label={`Delete ${s.title}`} onClick={() => onOpen({ kind: 'delete-song', song: s })}>Delete</Button>
              </div>
              {isVideo(s.url) ? <video controls preload="none" src={s.url} /> : <audio controls preload="none" src={s.url} />}
            </>
          )}
        </div>
      ))}
    </>
  );
}

function SongEditor({ person, song, people, roles, busy, onClose, onSave, onCreateProfile, onNote, takeImage }: {
  person: Lt1Person; song: Lt1Song; people: Lt1Person[]; roles: string[]; busy: boolean; onClose: () => void;
  onSave: (song: Lt1Song, details: SongDetails) => Promise<boolean>; onCreateProfile: (name: string) => Promise<string | null>;
  onNote: (text: string) => void; takeImage: (file: File, apply: (f: File) => void) => void;
}) {
  const [details, setDetails] = useState<SongDetails>({ title: song.title, credits: withUploader(song.credits, person), cover: null });
  const [reading, setReading] = useState(false);
  const problem = detailsProblem(details);
  /** For songs added before this page read files, or saved without their details. */
  const readFile = async () => {
    setReading(true);
    try {
      const res = await fetch(song.url);
      if (!res.ok) throw new Error('LT1 could not open the song file');
      const tags = await readSongTags(await res.blob(), people.map(p => p.name ?? ''));
      if (!tags.title && !tags.artists.length && !tags.cover) { onNote('This file has no details inside it'); return; }
      setDetails(d => ({
        title: tags.title ?? d.title,
        cover: tags.cover && !imageProblem(tags.cover) ? tags.cover : d.cover,
        credits: [...d.credits, ...(tags.artists.length ? creditsFor(tags.artists, person, people) : [])
          .filter(c => !d.credits.some(x => nameKey(x.name) === nameKey(c.name)))],
      }));
    } catch (e) {
      onNote(explain(e));
    } finally {
      setReading(false);
    }
  };
  return (
    <>
      <SongForm uploader={person} label={song.title} details={details} savedCover={song.cover} people={people} roles={roles} disabled={busy || reading}
        onChange={setDetails} onCover={f => takeImage(f, cover => setDetails(d => ({ ...d, cover })))}
        onCreateProfile={name => void onCreateProfile(name).then(id => {
          if (id) setDetails(d => ({ ...d, credits: d.credits.map(c => (!c.person && nameKey(c.name) === nameKey(name) ? { ...c, person: id } : c)) }));
        })} />
      <div className="lt1__row lt1__row--start">
        <Button busy={busy} disabled={reading || !!problem} onClick={() => void onSave(song, details).then(ok => { if (ok) onClose(); })}>Save</Button>
        <Button variant="secondary" busy={reading} disabled={busy} onClick={() => void readFile()}>Fill in from the file</Button>
        <Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
        {problem && <span className="hint">{problem}</span>}
      </div>
    </>
  );
}
