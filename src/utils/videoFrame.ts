/**
 * How the full-screen player rests a video on the screen (owner, 2027-01-02).
 *
 * A tall or square video fills the screen, cropping its edges. A landscape one shows its
 * full width instead, its middle a third of the way down, so the song name below never
 * covers it. Either can still be pinched between the two.
 */

export function isLandscape(aspect: number): boolean {
  return aspect > 1;
}

/**
 * How far a landscape video's middle sits from the screen's middle at full width, in dp
 * (negative = up). `top` / `bottom` are the edges of the free band between the header and
 * the song name. When the video is too tall for the band, the song name wins.
 */
export function landscapeRestOffset(
  { aspect, screenW, screenH, top, bottom }:
  { aspect: number; screenW: number; screenH: number; top: number; bottom: number },
): number {
  const half = screenW / aspect / 2;
  const middle = Math.min(Math.max(screenH / 3, top + half), bottom - half);
  return middle - screenH / 2;
}

/**
 * That offset while zooming: all of it at full width, none once the video fills the
 * screen, so a zoomed-in video never leaves a gap at the bottom.
 */
export function restOffsetAtScale(rest: number, scale: number, fillScale: number): number {
  'worklet';
  if (fillScale <= 1) { return 0; }
  return rest * Math.min(1, Math.max(0, 1 - (scale - 1) / (fillScale - 1)));
}
