import { useLayoutEffect, useRef, useState } from 'react';
import { axisTicks } from './chartScale';

export type Point = { label: string; value: number; hint?: string };

const HEIGHT = 210;
const TOP = 10;
const BOTTOM = 24;
const LEFT = 46;
const RIGHT = 14;

/**
 * One line over time. Hand-rolled for the reason in BarChart's header: no charting library.
 *
 * Drawn at the measured width rather than stretched from a fixed viewBox, which would squash
 * the axis text on a phone. Always offer the same numbers as a table beside it: hover does
 * not exist for a keyboard or a screen reader.
 */
export function LineChart({ points, label }: { points: readonly Point[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const peak = points.reduce((m, p) => Math.max(m, p.value), 0);
  const ticks = axisTicks(peak);
  const top = ticks[ticks.length - 1]!;
  const last = points.length - 1;
  const inner = Math.max(1, width - LEFT - RIGHT);
  const x = (i: number) => (last < 1 ? LEFT + inner / 2 : LEFT + (i / last) * inner);
  const y = (v: number) => TOP + (1 - v / top) * (HEIGHT - TOP - BOTTOM);

  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');
  const labels = Math.min(points.length, width < 480 ? 3 : 6);
  const labelled = [
    ...new Set(Array.from({ length: labels }, (_, i) => Math.round((i * last) / Math.max(1, labels - 1)))),
  ];
  // The list can get shorter while the pointer rests on it.
  const active = hovered !== null ? points[hovered] : undefined;

  return (
    <div
      className="d-line"
      ref={box}
      onPointerMove={e => {
        if (last < 0) return;
        const at = e.clientX - e.currentTarget.getBoundingClientRect().left;
        setHovered(Math.max(0, Math.min(last, Math.round(((at - LEFT) / inner) * last))));
      }}
      onPointerLeave={() => setHovered(null)}
    >
      {width > 0 && (
        <svg width={width} height={HEIGHT} role="img" aria-label={label}>
          {ticks.map(t => (
            <g key={t}>
              <path className="d-line__grid" d={`M${LEFT} ${y(t)}H${width}`} />
              <text x={LEFT - 8} y={y(t) + 4} textAnchor="end">
                {t.toLocaleString()}
              </text>
            </g>
          ))}
          {labelled.map(i => (
            <text
              key={i}
              x={x(i)}
              y={HEIGHT - 4}
              textAnchor={last < 1 ? 'middle' : i === 0 ? 'start' : i === last ? 'end' : 'middle'}
            >
              {points[i]?.label}
            </text>
          ))}
          {last >= 0 && (
            <>
              <path className="d-line__area" d={`${line}L${x(last)} ${y(0)}L${x(0)} ${y(0)}z`} />
              <path className="d-line__stroke" d={line} />
            </>
          )}
          {active && (
            <>
              <path className="d-line__cursor" d={`M${x(hovered!)} ${TOP}V${y(0)}`} />
              <circle className="d-line__dot" cx={x(hovered!)} cy={y(active.value)} r="5" />
            </>
          )}
        </svg>
      )}
      {active && (
        <span
          className="d-tip"
          style={{
            left: Math.max(90, Math.min(width - 90, x(hovered!))),
            top: Math.max(34, y(active.value) - 10),
          }}
        >
          {active.hint ?? `${active.label}: ${active.value.toLocaleString()}`}
        </span>
      )}
    </div>
  );
}
