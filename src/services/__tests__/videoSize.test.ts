/**
 * The saved video size is a hint: a database without the columns, or no connection, must
 * never cost an upload or break the player.
 */
import type { LivilClient } from '../../../shared/client';
import { cleanVideoSize, fetchVideoSize, saveVideoSize } from '../../../shared/services/videoSize';

const missingColumn = { message: 'column tracks.video_width does not exist' };

function writer(result: () => Promise<{ error: unknown }>) {
  const updates: unknown[] = [];
  const db = { from: () => ({ update: (row: unknown) => { updates.push(row); return { eq: result }; } }) };
  return { db: db as unknown as LivilClient, updates };
}
const reader = (result: () => Promise<unknown>) =>
  ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: result }) }) }) }) as unknown as LivilClient;

beforeEach(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => jest.restoreAllMocks());

describe('cleanVideoSize', () => {
  it('keeps whole pixels and refuses anything the database would', () => {
    expect(cleanVideoSize(1920, 1080.4)).toEqual({ width: 1920, height: 1080 });
    for (const [w, h] of [[0, 1080], [1920, null], [undefined, undefined], [NaN, 5], [20000, 1080]] as const) {
      expect(cleanVideoSize(w, h)).toBeNull();
    }
  });
});

describe('saveVideoSize', () => {
  it('writes both sides together', async () => {
    const { db, updates } = writer(async () => ({ error: null }));
    await saveVideoSize(db, 't1', { width: 1920, height: 1080 });
    expect(updates).toEqual([{ video_width: 1920, video_height: 1080 }]);
  });

  it('writes nothing when the size is unknown', async () => {
    const { db, updates } = writer(async () => ({ error: null }));
    await saveVideoSize(db, 't1', null);
    expect(updates).toEqual([]);
  });

  it('never throws', async () => {
    const size = { width: 1920, height: 1080 };
    await saveVideoSize(writer(async () => ({ error: missingColumn })).db, 't1', size);
    await saveVideoSize(writer(async () => { throw new Error('offline'); }).db, 't1', size);
  });
});

describe('fetchVideoSize', () => {
  it('reads a saved size, and null for anything else', async () => {
    expect(await fetchVideoSize(reader(async () => ({ data: { video_width: 1920, video_height: 1080 }, error: null })), 't1'))
      .toEqual({ width: 1920, height: 1080 });
    expect(await fetchVideoSize(reader(async () => ({ data: { video_width: null, video_height: null }, error: null })), 't1')).toBeNull();
    expect(await fetchVideoSize(reader(async () => ({ data: null, error: missingColumn })), 't1')).toBeNull();
    expect(await fetchVideoSize(reader(async () => { throw new Error('offline'); }), 't1')).toBeNull();
  });
});
