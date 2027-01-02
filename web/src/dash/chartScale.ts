/**
 * Round gridline values for a chart's left edge: 0 and up to four steps, the last at or above
 * the peak. Whole numbers only, because a play cannot be half.
 */
export function axisTicks(peak: number): number[] {
  const top = Math.max(1, Math.ceil(peak));
  const rough = top / 3;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map(m => m * unit).find(s => s >= rough && Number.isInteger(s)) ?? 1);
  const ticks = [0];
  while (ticks[ticks.length - 1]! < top) ticks.push(ticks[ticks.length - 1]! + step);
  return ticks;
}
