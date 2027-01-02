export type SortValue = string | number | null;

/**
 * Sort a copy of `rows`. A null value is UNKNOWN, not zero, so it goes last in both
 * directions: an old song without a recorded size is not the smallest song.
 */
export function sortRows<Row>(
  rows: readonly Row[],
  valueOf: (row: Row) => SortValue,
  ascending: boolean,
): Row[] {
  const dir = ascending ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = valueOf(a);
    const y = valueOf(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    if (typeof x === 'string' && typeof y === 'string') return x.localeCompare(y) * dir;
    return (Number(x) - Number(y)) * dir;
  });
}
