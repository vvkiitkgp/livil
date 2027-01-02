/**
 * A video's size in pixels as shown (after the phone's rotation tag), saved on its track at
 * upload so the full-screen player knows its shape before it loads (migration
 * 20270104000000). Shared so both clients write the columns identically.
 *
 * Neither call throws: without the columns, or offline, the player reads the size from the
 * video itself when it loads.
 */
import type { LivilClient } from '../client';

export type VideoSize = { width: number; height: number };

const MAX_SIDE = 16384; // `tracks_video_size_check`

/** Whole pixels within the database's limits, or null when either side is unusable. */
export function cleanVideoSize(
  width: number | null | undefined,
  height: number | null | undefined,
): VideoSize | null {
  const w = Math.round(Number(width));
  const h = Math.round(Number(height));
  const ok = (n: number) => Number.isFinite(n) && n >= 1 && n <= MAX_SIDE;
  return ok(w) && ok(h) ? { width: w, height: h } : null;
}

export async function saveVideoSize(
  db: LivilClient,
  trackId: string,
  size: VideoSize | null | undefined,
): Promise<void> {
  const clean = cleanVideoSize(size?.width, size?.height);
  if (!clean) return;
  try {
    const { error } = await db
      .from('tracks')
      .update({ video_width: clean.width, video_height: clean.height })
      .eq('id', trackId);
    if (error) console.log('[LIVIL][upload] video size not saved', error.message);
  } catch {
    /* best-effort; the player reads it from the video instead */
  }
}

export async function fetchVideoSize(db: LivilClient, trackId: string): Promise<VideoSize | null> {
  try {
    const { data, error } = await db
      .from('tracks')
      .select('video_width, video_height')
      .eq('id', trackId)
      .maybeSingle();
    return error || !data ? null : cleanVideoSize(data.video_width, data.video_height);
  } catch {
    return null;
  }
}
