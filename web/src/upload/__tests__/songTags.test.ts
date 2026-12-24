import { nameKey, splitArtists } from '../songTags';

describe('splitArtists', () => {
  it('gives one name per artist, however the file joins them', () => {
    expect(splitArtists(['Anirudh Ravichander, Jonita Gandhi & Arijit Singh'], [])).toEqual(['Anirudh Ravichander', 'Jonita Gandhi', 'Arijit Singh']);
    expect(splitArtists(['Ed Sheeran (feat. Shakira)'], [])).toEqual(['Ed Sheeran', 'Shakira']);
    expect(splitArtists(['A; B', 'b'], [])).toEqual(['A', 'B']);
  });

  it('keeps a known name whole, and names that only look like a separator', () => {
    expect(splitArtists(['Salim & Sulaiman'], ['Salim & Sulaiman'])).toEqual(['Salim & Sulaiman']);
    expect(splitArtists(['AC/DC', 'Daft Punk'], [])).toEqual(['AC/DC', 'Daft Punk']);
  });

  it('works in other scripts and ignores empty names', () => {
    expect(splitArtists(['అనిరుధ్, ', ''], [])).toEqual(['అనిరుధ్']);
  });
});

it('matches a name however it is punctuated', () => {
  expect(nameKey('K. S. Chithra')).toBe(nameKey('KS chithra'));
  expect(nameKey('రామ')).not.toBe(nameKey('రమ'));
  expect(nameKey('Rosalía')).toBe(nameKey('Rosalia'));
});
