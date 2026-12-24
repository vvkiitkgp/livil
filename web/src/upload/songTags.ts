/**
 * The title, artists, cover and length written inside a song file.
 *
 * `embeddedArt.ts` reads covers from ID3 tags only, so an M4A or FLAC gives nothing. This uses
 * music-metadata, which reads every format Livil takes. It is loaded on first use: only the
 * LT1 page needs it.
 */
export type SongTags = { title: string | null; artists: string[]; cover: File | null; seconds: number | null };

const NONE: SongTags = { title: null, artists: [], cover: null, seconds: null };
const COVER_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** "K. S. Chithra", "KS Chithra" and "k.s. chithra" are the same person. */
export const nameKey = (name: string) => 
  // Latin accents go, but the vowel signs of Telugu, Hindi and the like are part of the name.
  name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/**
 * One name per artist. Files often hold them as one text: "Anirudh Ravichander, Jonita Gandhi".
 * A text that is already a known name is left whole, so a band called "A & B" stays one.
 */
export function splitArtists(texts: string[], known: string[]): string[] {
  const whole = new Set(known.map(nameKey));
  const names = texts
    .flatMap(t => (whole.has(nameKey(t)) ? [t] : t.split(/\s*[,;|&]\s*|\s+\/\s+|[\s([]+(?:feat|ft|featuring)\b\.?\s*/i)))
    .map(n => n.replace(/^[\s([]+|[\s)\]]+$/g, '').slice(0, 60))
    .filter(n => nameKey(n));
  return names.filter((n, i) => names.findIndex(m => nameKey(m) === nameKey(n)) === i);
}

/** Never throws: a file without details just gives none. */
export async function readSongTags(file: Blob, known: string[]): Promise<SongTags> {
  try {
    const { parseBlob, selectCover } = await import('music-metadata');
    const { common, format } = await parseBlob(file, { duration: true });
    const picture = selectCover(common.picture);
    const mime = picture?.format.toLowerCase() ?? '';
    const ext = COVER_EXT[mime];
    // Some files list only the first artist separately, and all of them in the joined text.
    const joined = splitArtists(common.artist ? [common.artist] : [], known);
    const listed = splitArtists(common.artists ?? [], known);
    return {
      title: common.title?.trim().slice(0, 120) || null,
      artists: joined.length > listed.length ? joined : listed,
      cover: picture && ext ? new File([picture.data.slice()], `cover.${ext}`, { type: mime === 'image/jpg' ? 'image/jpeg' : mime }) : null,
      seconds: format.duration ? Math.round(format.duration) : null,
    };
  } catch (e) {
    console.warn('[LT1] could not read the song details', e);
    return NONE;
  }
}
