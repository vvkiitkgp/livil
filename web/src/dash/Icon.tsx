/**
 * The dashboard's line icons: one 24-unit grid, drawn in `currentColor`.
 *
 * Inline paths rather than an icon package: the dashboard uses about thirty, and the mobile
 * app's `Icon` is built on react-native-svg, which does not run here. Add an icon by adding
 * its path; never use a unicode glyph as an icon.
 */
const PATHS = {
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z',
  music: 'M4.500 17.500a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0M14.500 15.500a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0M9.500 17.500V6.500l10-2v11',
  upload: 'M12 16V5M7.500 9L12 4.500 16.500 9M5 19.500h14',
  chart: 'M4 20h16M7 16v-4M12 16V6M17 16V9',
  user: 'M8.200 8.500a3.800 3.800 0 1 0 7.600 0a3.800 3.800 0 1 0-7.600 0M4.500 20a7.500 7.500 0 0 1 15 0',
  mail: 'M5 5.500h14a1.500 1.500 0 0 1 1.500 1.500v10a1.500 1.500 0 0 1-1.500 1.500H5A1.500 1.500 0 0 1 3.500 17V7A1.500 1.500 0 0 1 5 5.500zM4 7l8 6 8-6',
  bell: 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4',
  menu: 'M4 7h16M4 12h16M4 17h16',
  search: 'M4.500 11a6.500 6.500 0 1 0 13 0a6.500 6.500 0 1 0-13 0M16 16l4 4',
  play: 'M8 5.500v13l10.500-6.500z',
  pause: 'M9 6v12M15 6v12',
  calendar: 'M5.500 6h13A1.500 1.500 0 0 1 20 7.500v11a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 18.500v-11A1.500 1.500 0 0 1 5.500 6zM4 10.500h16M8.500 4v4M15.500 4v4',
  lock: 'M7 11h10a1.500 1.500 0 0 1 1.500 1.500v6A1.500 1.500 0 0 1 17 20H7a1.500 1.500 0 0 1-1.500-1.500v-6A1.500 1.500 0 0 1 7 11zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  close: 'M6.500 6.500l11 11M17.500 6.500l-11 11',
  clock: 'M3.500 12a8.500 8.500 0 1 0 17 0a8.500 8.500 0 1 0-17 0M12 7.500V12l3 2',
  left: 'M14.500 6L8.500 12l6 6',
  right: 'M9.500 6l6 6-6 6',
  sort: 'M8 10l4-4 4 4M8 14l4 4 4-4',
  ascending: 'M8 14l4-4 4 4',
  descending: 'M8 10l4 4 4-4',
  info: 'M3.500 12a8.500 8.500 0 1 0 17 0a8.500 8.500 0 1 0-17 0M12 11v5M12 8v.1',
  warning: 'M12 4.500l8.500 15h-17zM12 10v4.500M12 17v.1',
  plus: 'M12 5v14M5 12h14',
  edit: 'M5 19l1-4L16 5l3 3L9 18z',
  heart: 'M12 19.500C6 15.500 4 12.500 4 9.500A4 4 0 0 1 12 8a4 4 0 0 1 8 1.500c0 3-2 6-8 10z',
  comment: 'M4.500 6h15v10.500H11L7 20v-3.500H4.500z',
  repost: 'M5 11V9a2 2 0 0 1 2-2h11M15 4l3 3-3 3M19 13v2a2 2 0 0 1-2 2H6M9 20l-3-3 3-3',
} as const;

export type IconName = keyof typeof PATHS;

/** Decorative by default: the control around it carries the accessible name. */
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="d-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
