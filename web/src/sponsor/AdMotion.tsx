import type { ReactNode } from 'react';
import type { AdOption, SongKind } from '../sponsorship/types';

const Note = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M-4 7V-7L7-9V5" />
    <circle cx="-6.5" cy="7" r="2.5" />
    <circle cx="4.5" cy="5" r="2.5" />
  </g>
);

const AdWord = ({ x, y }: { x: number; y: number }) => (
  <text x={x} y={y} textAnchor="middle" dominantBaseline="central">
    Ad
  </text>
);

const SCENES: Record<AdOption, (kind: SongKind) => ReactNode> = {
  cover: () => (
    <>
      <g className="m-side">
        <rect x="23" y="11" width="50" height="50" rx="8" />
        <circle cx="38" cy="26" r="4.5" />
        <path d="M23 52l14-13 10 9 9-11 17 16" />
      </g>
      <g className="m-side m-side--back">
        <rect x="23" y="11" width="50" height="50" rx="8" />
        <rect className="m-dash" x="29" y="17" width="38" height="38" rx="4" />
        <AdWord x={48} y={36} />
      </g>
    </>
  ),
  // At the top right with the image on its right end, as in the app.
  pill: () => (
    <>
      <rect x="10" y="9" width="76" height="54" rx="8" />
      <path d="M42 34v17l14-8.5z" />
      <g className="m-pill">
        <rect x="39" y="15" width="41" height="13" rx="6.5" />
        <circle cx="73.5" cy="21.5" r="2.5" />
        <path d="M46 21.5h19" />
      </g>
    </>
  ),
  notification: () => (
    <>
      <path className="m-phone" d="M26 71V13a9 9 0 0 1 9-9h26a9 9 0 0 1 9 9v58" />
      <path className="m-phone" d="M44 10h8M36 53h24M36 61h15" />
      <g className="m-push">
        <rect className="m-card" x="13" y="17" width="70" height="24" rx="7" />
        <circle cx="25" cy="29" r="5" />
        <path d="M36 25.5h36M36 32.5h22" />
      </g>
    </>
  ),
  // Livil's seek bar: the ad is the yellow part, and the song only starts after it.
  preroll: kind => (
    <>
      <g className="m-first">
        <rect x="33" y="10" width="30" height="22" rx="6" />
        <AdWord x={48} y={21.5} />
      </g>
      <g className="m-then">{kind === 'video' ? <path d="M42 11v20l16-10z" /> : <Note x={48} y={22} />}</g>
      <path className="m-track" d="M8 51h80" />
      <path className="m-played" d="M8 51h80" pathLength="1" />
      <path className="m-gap" d="M10 51h22" />
      <path className="m-adbar" d="M8 51h24" />
      <circle className="m-thumb" cx="8" cy="51" r="5.5" />
    </>
  ),
};

/** A small moving line drawing of one kind of ad. Decoration: the words beside it say the same. */
export function AdMotion({ option, kind }: { option: AdOption; kind: SongKind }) {
  return (
    <svg className="s-motion" viewBox="0 0 96 72" aria-hidden="true" focusable="false">
      {SCENES[option](kind)}
    </svg>
  );
}
