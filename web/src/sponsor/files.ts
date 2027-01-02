import type { SongKind } from '../sponsorship/types';

/** What the `sponsor-ads` bucket takes. */
export const FILE_TYPES = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'video/mp4',
} as const;
export type Extension = keyof typeof FILE_TYPES;
export type FileUse = 'picture' | SongKind;

const USES: Record<FileUse, readonly Extension[]> = {
  picture: ['jpg', 'png', 'webp'],
  audio: ['mp3', 'm4a'],
  video: ['mp4'],
};
const BY_TYPE: Record<string, Extension> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'video/mp4': 'mp4',
};

export const acceptFor = (use: FileUse) => USES[use].map(e => `.${e}`).join(',') + (use === 'picture' ? ',.jpeg' : '');

/** From the type the browser reports, or the name where it reports none (M4A on some systems). */
export function fileExtension(file: Pick<File, 'name' | 'type'>): Extension | null {
  if (file.type) return BY_TYPE[file.type] ?? null;
  const ending = file.name.split('.').pop()?.toLowerCase().replace('jpeg', 'jpg') ?? '';
  return Object.hasOwn(FILE_TYPES, ending) ? (ending as Extension) : null;
}

const MB = 1024 * 1024;
const MAX_MB: Record<FileUse, number> = { picture: 5, audio: 25, video: 25 };
const WRONG_TYPE: Record<FileUse, string> = {
  picture: 'Choose a JPG, PNG or WebP picture.',
  audio: 'Choose an MP3 or M4A file.',
  video: 'Choose an MP4 video.',
};

/** Words for why this file cannot be used, or null. */
export function fileProblem(file: Pick<File, 'name' | 'type' | 'size'>, use: FileUse): string | null {
  const extension = fileExtension(file);
  if (!extension || !USES[use].includes(extension)) return WRONG_TYPE[use];
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_MB[use] * MB) return `This file is too large. The limit is ${MAX_MB[use]} MB.`;
  return null;
}

/** An ad before the song is 10 seconds. Encoders add a little, so half a second either way is fine. */
export function lengthProblem(ms: number): string | null {
  if (ms >= 9500 && ms <= 10500) return null;
  return `The ad must be 10 seconds long. This file is ${(ms / 1000).toFixed(1)} seconds.`;
}

/** Opens the file the way a player would. Null when the browser cannot read it. */
export function mediaLength(file: File, kind: SongKind): Promise<number | null> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(kind);
    const done = (ms: number | null) => {
      clearTimeout(timer);
      el.removeAttribute('src');
      URL.revokeObjectURL(url);
      resolve(ms);
    };
    const timer = setTimeout(() => done(null), 15_000);
    el.preload = 'metadata';
    el.onloadedmetadata = () =>
      done(Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration * 1000) : null);
    el.onerror = () => done(null);
    el.src = url;
  });
}

/** Whether the browser can draw it, so a broken picture is found before it is sent. */
export function isPicture(file: File): Promise<boolean> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const done = (ok: boolean) => {
      URL.revokeObjectURL(url);
      resolve(ok);
    };
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = url;
  });
}
