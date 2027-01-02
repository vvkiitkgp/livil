import type { IconName } from '../dash/Icon';
import type { AdOption, SongKind } from './types';

/** The order every list of options uses. */
export const AD_OPTIONS: readonly AdOption[] = ['cover', 'pill', 'preroll', 'notification'];

const NAMES: Record<AdOption, string> = {
  cover: 'Rotating cover',
  pill: 'Pill on the video',
  preroll: 'Ad before the song',
  notification: 'Notification',
};

/** One icon per option, the same on both dashboards. */
const ICONS: Record<AdOption, IconName> = {
  cover: 'adCover',
  pill: 'adPill',
  preroll: 'adPreroll',
  notification: 'bell',
};

export const optionName = (option: AdOption) => NAMES[option];
export const optionIcon = (option: AdOption) => ICONS[option];

/** A cover only turns on an audio song, and a pill needs a picture to sit on. */
export function optionsFor(kind: SongKind): AdOption[] {
  return AD_OPTIONS.filter(o => (o === 'cover' ? kind === 'audio' : o === 'pill' ? kind === 'video' : true));
}
