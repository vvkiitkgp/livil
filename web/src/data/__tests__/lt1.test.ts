import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { imageProblem, songMatches, songProblem, titleFromFile, uniqueCredits, withUploader } from '../lt1';

describe('LT1 page', () => {
  it('always talks to LT1, whatever backend the dashboard was built for', () => {
    const source = readFileSync(join(__dirname, '../lt1.ts'), 'utf8');
    expect(source.match(/https:\/\/\w+\.supabase\.co/g)).toEqual(['https://dvgbjwhdwlpfltazawkb.supabase.co']);
    expect(source).not.toMatch(/from '\.\.\/supabase'|import\.meta\.env/);
  });

  it('accepts what Livil plays, up to 50 MB', () => {
    expect(songProblem({ name: 'A.MP3', size: 1 })).toBeNull();
    expect(songProblem({ name: 'notes.txt', size: 1 })).toMatch(/Not a song/);
    expect(songProblem({ name: 'a.wav', size: 51 * 1024 * 1024 })).toMatch(/50 MB/);
    expect(imageProblem({ name: 'a.heic', size: 1 })).toMatch(/JPG/);
  });

  it('takes the title from the file name', () => {
    expect(titleFromFile("Mr. Song (Don't Stop).mp3")).toBe("Mr. Song (Don't Stop)");
    expect(titleFromFile(`${'x'.repeat(200)}.mp3`)).toHaveLength(120);
  });

  it('finds a song by title, uploader or collaborator', () => {
    const song = { id: '1', title: 'Hukum - Thalaivar Alappara', url: '', cover: null, credits: [{ person: null, name: 'Rosalía', role: 'Vocals' }] };
    const finds = (search: string) => songMatches(search, song, { name: 'A. R. Rahman', username: 'arr_test' });
    for (const search of ['', '  ', 'hukum', 'ALAPPARA huk', 'a. r. rahman', 'AR Rahman', 'rosalia', 'hukum rahman']) expect([search, finds(search)]).toEqual([search, true]);
    for (const search of ['jailer', 'hukum anirudh']) expect([search, finds(search)]).toEqual([search, false]);
  });

  it('always gives the uploader a row of their own, first', () => {
    const me = { id: 'me', name: 'Me', username: 'me_test' };
    const guest = { person: null, name: 'Guest', role: 'Vocals' };
    expect(withUploader([guest], me)).toEqual([{ person: 'me', name: 'Me', role: 'Lead Vocals' }, guest]);
    const mine = [{ person: 'me', name: 'Me', role: 'Drums' }, { person: 'me', name: 'Me', role: 'Mixing' }];
    expect(withUploader([guest, ...mine], me)).toEqual([mine[0], guest, mine[1]]);
    expect(uniqueCredits([{ ...mine[0], picked: true }, mine[0], mine[1]])).toEqual(mine);
  });
});
