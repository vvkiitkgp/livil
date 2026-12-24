/** Every song on LT1, beside the profiles on /studio/lt1: search, play, upload, edit and delete. */
import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { ModalLayer } from '../components/ModalLayer';
import { isVideo, SONG_ACCEPT, songMatches, type Lt1Person, type Lt1Song } from '../data/lt1';
import { nameKey, readSongTags } from '../upload/songTags';
import { FileButton } from './Lt1FileButton';

export function SongsPanel({ people, onUpload, onPerson, onEdit, onDelete }: {
  people: Lt1Person[]; onUpload: (files: File[]) => void; onPerson: (person: Lt1Person) => void;
  onEdit: (person: Lt1Person, song: Lt1Song) => void; onDelete: (song: Lt1Song) => void;
}) {
  const [search, setSearch] = useState('');
  /** One player at a time: opening another song closes, and so stops, this one. */
  const [playing, setPlaying] = useState<string | null>(null);
  const all = people.flatMap(person => person.songs.map(song => ({ person, song })))
    .sort((a, b) => a.song.title.localeCompare(b.song.title));
  const shown = all.filter(({ person, song }) => songMatches(search, song, person));
  return (
    <section className="lt1__songs" id="lt1-songs" aria-label="All songs">
      <div className="lt1__row">
        <h2 className="lt1__title">Songs <span className="hint">{shown.length < all.length ? `${shown.length} of ${all.length}` : all.length}</span></h2>
        <FileButton label="Upload songs" accept={SONG_ACCEPT} multiple className="btn btn--primary btn--md" onFiles={onUpload} />
      </div>
      <input className="field__input" type="search" aria-label="Search songs" placeholder="Search songs or artists" value={search} onChange={e => setSearch(e.target.value)} />
      <div className="lt1__list">
        {!shown.length && <p className="hint">{all.length ? 'No songs match.' : 'No songs yet. Upload the first one.'}</p>}
        {shown.map(({ person, song }) => {
          const guests = [...new Set(song.credits.filter(c => c.person !== person.id).map(c => c.name))];
          const open = playing === song.id;
          return (
            <div key={song.id} className="lt1__song">
              <div className="lt1__row lt1__row--tight">
                <button type="button" className="lt1__cover lt1__cover--play" aria-label={`${open ? 'Close' : 'Play'} ${song.title}`} aria-expanded={open}
                  onClick={() => setPlaying(open ? null : song.id)}>
                  {song.cover ? <img src={song.cover} alt="" loading="lazy" /> : null}
                  <span aria-hidden="true">{open ? '×' : '▶'}</span>
                </button>
                <div className="lt1__grow">
                  <strong>{song.title}</strong>
                  <p className="hint">
                    <button type="button" className="lt1__link" onClick={() => onPerson(person)}>{person.name || person.username}</button>
                    {guests.length > 0 && ` with ${guests.join(', ')}`}
                  </p>
                </div>
                <Button size="sm" variant="ghost" aria-label={`Edit ${song.title}`} onClick={() => onEdit(person, song)}>Edit</Button>
                <Button size="sm" variant="ghost" aria-label={`Delete ${song.title}`} onClick={() => onDelete(song)}>Delete</Button>
              </div>
              {open && (isVideo(song.url) ? <video controls autoPlay src={song.url} /> : <audio controls autoPlay src={song.url} />)}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Asks whose songs the picked files are. Starts at the first file's artist, if they have a profile. */
export function UploadForDialog({ files, people, onClose, onPick }: {
  files: File[]; people: Lt1Person[]; onClose: () => void; onPick: (person: Lt1Person) => void;
}) {
  const [id, setId] = useState('');
  useEffect(() => {
    let gone = false;
    void readSongTags(files[0], people.map(p => p.name ?? '')).then(tags => {
      const artist = tags.artists.map(a => people.find(p => nameKey(p.name ?? '') === nameKey(a))).find(Boolean);
      // Never over a choice already made.
      if (artist && !gone) setId(now => now || artist.id);
    });
    return () => { gone = true; };
  }, [files, people]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const person = people.find(p => p.id === id);
  return (
    <ModalLayer>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Who is uploading?">
        <form className="modal__panel confirm" onSubmit={e => { e.preventDefault(); if (person) onPick(person); }}>
          <h3 className="confirm__title display">Who is uploading?</h3>
          <p className="hint">{files.length === 1 ? files[0].name : `${files.length} songs go on this profile.`} You can check the details next.</p>
          <select className="field__input" aria-label="Profile" autoFocus value={id} onChange={e => setId(e.target.value)}>
            <option value="" disabled>Pick a profile</option>
            {people.map(p => <option key={p.id} value={p.id}>{p.name || p.username}</option>)}
          </select>
          <div className="filerow confirm__actions">
            <Button type="submit" disabled={!person}>Continue</Button>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          </div>
        </form>
      </div>
    </ModalLayer>
  );
}
