import type { SongKind } from '../sponsorship/types';
import { FILE_TYPES, fileExtension } from './files';

/** How long an ad before the song is. */
export const AD_SECONDS = 10;
/** Enough for a phone, and it keeps ten seconds far under the size limit. */
const LONGEST_SIDE = 1920;

/**
 * Cuts `AD_SECONDS` out of a file, starting at `start`. Sound is copied as it is, so it loses no
 * quality and works in every browser; it can only be cut between packets, which puts the start a
 * few hundredths of a second off. Video is encoded again, because copying it could only start at
 * a key frame, which can be seconds away. Throws when this browser cannot do it.
 */
export async function trimFile(file: File, kind: SongKind, start: number): Promise<File> {
  // Loaded only when someone trims.
  // Named one by one, so the build leaves out the formats nobody needs here.
  const {
    BlobSource,
    BufferTarget,
    Conversion,
    Input,
    MP3,
    MP4,
    Mp3OutputFormat,
    Mp4OutputFormat,
    Output,
    QTFF,
    QUALITY_HIGH,
  } = await import('mediabunny');
  const extension = fileExtension(file)!;
  const input = new Input({ source: new BlobSource(file), formats: [MP3, MP4, QTFF] });
  try {
    const picture = kind === 'video' ? await input.getPrimaryVideoTrack() : null;
    const sound = await input.getPrimaryAudioTrack();
    const size = picture && fitInside(await picture.getDisplayWidth(), await picture.getDisplayHeight());
    const target = new BufferTarget();
    const conversion = await Conversion.init({
      input,
      output: new Output({
        target,
        format: extension === 'mp3' ? new Mp3OutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' }),
      }),
      tracks: 'primary',
      video: size ? { ...size, codec: 'avc', quality: QUALITY_HIGH, forceTranscode: true } : { discard: true },
      audio: kind === 'video' ? { codec: 'aac' } : {},
      trim: { start, end: start + AD_SECONDS },
      copy: { boundaryPolicy: 'shrink', shiftTolerance: 0.1 },
      // A phone writes where a video was filmed into the file. None of that is sent.
      tags: {},
      showWarnings: false,
    });
    const used = conversion.utilizedTracks;
    // A track left out would give a silent ad, or one without its picture.
    if (!conversion.isValid || (sound && !used.includes(sound)) || (kind === 'video' ? !picture || !used.includes(picture) : !sound)) {
      throw new Error('cannot trim here');
    }
    await conversion.execute();
    return new File([target.buffer!], file.name, { type: FILE_TYPES[extension] });
  } finally {
    input.dispose();
  }
}

/** Never larger than it was. H.264 needs even numbers. */
export function fitInside(width: number, height: number): { width: number; height: number; fit: 'fill' } {
  const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { width: even(width), height: even(height), fit: 'fill' };
}

/** 64.25 is "1:04.3": tenths, because that is how finely the start can be moved. */
export function clock(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
}
