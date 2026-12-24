/**
 * Test people and songs on LT1, the disposable test backend (ADR-0038).
 *
 * Its own client on purpose. The rest of the dashboard talks to whichever backend it was built
 * for, which is production on livil-music.com. This always talks to LT1, and keeps its login
 * under its own key, so the two logins can never mix. The key is public by design: LT1 checks
 * who is signed in on every call and every upload.
 *
 * The lt1_* functions exist only on LT1 (scripts/lt1-page.sql), never as a migration.
 */
import { createClient } from '@supabase/supabase-js';
import { isPresetRole, ROLES } from '@shared/constants/roles';
import { nameKey } from '../upload/songTags';

const URL = 'https://dvgbjwhdwlpfltazawkb.supabase.co';
const KEY = 'sb_publishable_KFC0WNPSnCrKrrGT4eycyg_Ic9_i1El';

export const lt1 = createClient(URL, KEY, {
  auth: { storageKey: 'livil-lt1-login', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

/** `person` is a profile on LT1. Null means a name only. */
export type Lt1Credit = {
  person: string | null;
  name: string;
  role: string;
  /** The role was chosen by hand, so nothing may change it. Never saved. */
  picked?: boolean;
};

export const DEFAULT_ROLE = 'Lead Vocals';
/** The app's list plus two for film music, which only this page has. */
export const LT1_ROLES = ['Music Director', 'Composer', ...ROLES];
export type Lt1Song = { id: string; title: string; url: string; cover: string | null; credits: Lt1Credit[] };
export type Lt1Person = {
  id: string;
  name: string | null;
  username: string;
  bio: string | null;
  photo: string | null;
  email: string;
  /** The two logins that manage LT1. They cannot be deleted. */
  fixed: boolean;
  songs: Lt1Song[];
};

/** The Free plan's limit for one file. */
const MAX_SONG_BYTES = 50 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const SONG_TYPES: Record<string, string> = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac',
  mp4: 'video/mp4', mov: 'video/quicktime',
};
const IMAGE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
};
export const SONG_ACCEPT = Object.keys(SONG_TYPES).map(e => `.${e}`).join(',');
export const IMAGE_ACCEPT = Object.values(IMAGE_TYPES).join(',');

export const isVideo = (url: string) => /\.(mp4|mov)$/i.test(url);
const extension = (name: string) => (name.split('.').pop() ?? '').toLowerCase();

/** Why a file cannot be used, or null. */
export function songProblem(file: { name: string; size: number }): string | null {
  if (!SONG_TYPES[extension(file.name)]) return 'Not a song or video Livil can play';
  if (file.size > MAX_SONG_BYTES) return 'Over 50 MB, too big for LT1';
  return null;
}
export function imageProblem(file: { name: string; size: number }): string | null {
  if (!IMAGE_TYPES[extension(file.name)]) return 'Pick a JPG, PNG or WebP picture';
  if (file.size > MAX_IMAGE_BYTES) return 'That picture is over 10 MB';
  return null;
}

/** The file name without its extension, within the 120 letters a title may have. */
export const titleFromFile = (name: string) => name.replace(/\.[^.]+$/, '').trim().slice(0, 120);

export function explain(e: unknown): string {
  const message = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  return /failed to fetch|networkerror|load failed/i.test(message)
    ? 'Cannot reach LT1. Check your internet, or LT1 may be paused.'
    : message;
}

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await lt1.rpc(fn, args);
  // The page was updated, but LT1's own half of it was not.
  if (error?.code === 'PGRST202') throw new Error('LT1 is behind this page. Run: npm run lt1:apply');
  if (error) throw new Error(error.message);
  return data as T;
}

export const listPeople = () => call<Lt1Person[]>('lt1_list');
/** Custom roles used before, by anyone on LT1. */
export const listRoles = async () => (await call<string[]>('lt1_roles')).filter(r => !LT1_ROLES.includes(r));

type Bucket = 'tracks-media' | 'avatars';

/** XMLHttpRequest because supabase-js uploads with fetch, which reports no progress. */
async function upload(bucket: Bucket, path: string, file: File, type: string, onProgress?: (part: number) => void) {
  const { data } = await lt1.auth.getSession();
  if (!data.session) throw new Error('Please sign in again');
  const token = data.session.access_token;
  await new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${URL}/storage/v1/object/${bucket}/${path}`);
    x.setRequestHeader('apikey', KEY);
    x.setRequestHeader('Authorization', `Bearer ${token}`);
    x.setRequestHeader('Content-Type', type);
    x.upload.onprogress = e => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    x.onload = () => {
      if (x.status < 300) return resolve();
      let message = '';
      try { message = JSON.parse(x.responseText).message; } catch { /* not JSON */ }
      reject(new Error(message || `The upload failed (${x.status})`));
    };
    x.onerror = () => reject(new Error('The upload failed. Check your internet.'));
    x.send(file);
  });
  return `${URL}/storage/v1/object/public/${bucket}/${path}`;
}

/** Every word of the search is in the title, the uploader or a collaborator. */
export function songMatches(search: string, song: Lt1Song, uploader: Pick<Lt1Person, 'name' | 'username'>): boolean {
  const text = [song.title, uploader.name ?? '', uploader.username, ...song.credits.map(c => c.name)].map(nameKey).join(' ');
  return search.split(/\s+/).map(nameKey).every(word => text.includes(word));
}

/** Best effort: a file left behind is harmless, so this never stops a delete. */
async function removeFiles(urls: (string | null)[]) {
  for (const bucket of ['tracks-media', 'avatars'] as const) {
    const start = `${URL}/storage/v1/object/public/${bucket}/`;
    const paths = urls.filter((u): u is string => !!u?.startsWith(start)).map(u => decodeURIComponent(u.slice(start.length)));
    if (!paths.length) continue;
    const { error } = await lt1.storage.from(bucket).remove(paths);
    if (error) console.warn('[LT1] file left behind', error.message);
  }
}

/** Creates the profile when there is no person yet. Returns its id. */
export const savePerson = (person: Lt1Person | null, name: string, bio: string) =>
  call<string>('lt1_save_person', { p_id: person?.id ?? null, p_name: name, p_bio: bio, p_photo: person?.photo ?? null });

export async function setPhoto(person: Lt1Person, file: File) {
  const ext = extension(file.name);
  const url = await upload('avatars', `${person.id}/${crypto.randomUUID()}.${ext}`, file, IMAGE_TYPES[ext]);
  await call('lt1_save_person', { p_id: person.id, p_name: person.name, p_bio: person.bio, p_photo: url });
  await removeFiles([person.photo]);
}

export async function deletePerson(person: Lt1Person) {
  await call('lt1_delete_person', { p_id: person.id });
  await removeFiles([person.photo, ...person.songs.flatMap(s => [s.url, s.cover])]);
}

export type SongDetails = { title: string; credits: Lt1Credit[]; cover: File | null };

/** The uploader first, always there, so their own role can be picked like everyone else's. */
export const withUploader = (credits: Lt1Credit[], owner: Pick<Lt1Person, 'id' | 'name' | 'username'>): Lt1Credit[] => [
  credits.find(c => c.person === owner.id) ?? { person: owner.id, name: owner.name || owner.username, role: DEFAULT_ROLE },
  ...credits.filter((c, i) => c.person !== owner.id || i !== credits.findIndex(x => x.person === owner.id)),
];

/** The same person in the same role twice is one credit. */
export const uniqueCredits = (credits: Lt1Credit[]) => {
  const seen = new Set<string>();
  return credits
    .map(c => ({ person: c.person, name: c.name.trim(), role: c.role.trim() }))
    .filter(c => {
      const key = `${c.person ?? nameKey(c.name)}|${c.role.toLowerCase()}`;
      return seen.has(key) ? false : seen.add(key);
    });
};

const saveSong = (person: Lt1Person, id: string, url: string, details: SongDetails, cover: string | null, seconds: number | null) => {
  const credits = uniqueCredits(details.credits);
  return call('lt1_save_song', {
    p_id: id, p_person: person.id, p_title: details.title, p_url: url, p_cover: cover, p_seconds: seconds, p_credits: credits,
    p_new_roles: credits.map(c => c.role).filter(r => !isPresetRole(r) && !LT1_ROLES.includes(r)),
  });
};

const uploadCover = (person: Lt1Person, songId: string, file: File) => {
  const ext = extension(file.name);
  return upload('tracks-media', `${person.id}/${songId}/cover-${crypto.randomUUID().slice(0, 8)}.${ext}`, file, IMAGE_TYPES[ext]);
};

export async function addSong(person: Lt1Person, file: File, details: SongDetails, seconds: number | null, onProgress: (part: number) => void) {
  const id = crypto.randomUUID();
  const ext = extension(file.name);
  const sent: string[] = [];
  try {
    const url = await upload('tracks-media', `${person.id}/${id}/media.${ext}`, file, SONG_TYPES[ext], onProgress);
    sent.push(url);
    const cover = details.cover && await uploadCover(person, id, details.cover);
    if (cover) sent.push(cover);
    await saveSong(person, id, url, details, cover, seconds);
  } catch (e) {
    await removeFiles(sent);
    throw e;
  }
}

/** Without a new cover, the song keeps the one it has. */
export async function updateSong(person: Lt1Person, song: Lt1Song, details: SongDetails) {
  const cover = details.cover && await uploadCover(person, song.id, details.cover);
  try {
    await saveSong(person, song.id, song.url, details, cover ?? song.cover, null);
  } catch (e) {
    await removeFiles([cover]);
    throw e;
  }
  if (cover) await removeFiles([song.cover]);
}

export async function deleteSong(song: Lt1Song) {
  await call('lt1_delete_song', { p_id: song.id });
  await removeFiles([song.url, song.cover]);
}
