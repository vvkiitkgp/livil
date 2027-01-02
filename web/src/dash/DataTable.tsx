import { useId, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { Icon } from './Icon';
import { sortRows, type SortValue } from './sortRows';

export type Column<Row> = {
  key: string;
  title: string;
  cell: (row: Row) => ReactNode;
  /** Right-aligned with lined-up digits, and sorted largest first. */
  numeric?: boolean;
  /** Kept on one line, and sorted newest first; `sortValue` must return a timestamp. */
  date?: boolean;
  /** Makes the column sortable. Null means unknown and always sorts last. */
  sortValue?: (row: Row) => SortValue;
};

type Sort = { key: string; ascending: boolean };

/**
 * The dashboard table: sortable headers, pages, and whole-row links.
 *
 * On a phone each row becomes a stack of "label: value" lines and the headers become a
 * "Sort by" menu, so a wide table never needs sideways scrolling. The labels come from
 * `data-label`, which is why a cell's column title must be plain text.
 */
export function DataTable<Row>({
  label,
  columns,
  rows,
  rowKey,
  rowHref,
  initialSort,
  pageSize = 20,
}: {
  label: string;
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** Opens on a click anywhere in the row. Put a real link in one cell too, for the keyboard. */
  rowHref?: (row: Row) => string;
  initialSort?: Sort;
  pageSize?: number;
}) {
  const navigate = useNavigate();
  const sortId = useId();
  const [sort, setSort] = useState<Sort | undefined>(initialSort);
  const [wantedPage, setPage] = useState(0);
  // A search or filter changed the list: start again at its first page. Done while rendering
  // so the wrong page is never painted.
  const [rowCount, setRowCount] = useState(rows.length);
  if (rowCount !== rows.length) {
    setRowCount(rows.length);
    setPage(0);
  }

  const sortable = columns.filter(c => c.sortValue);
  const by = sortable.find(c => c.key === sort?.key);
  const sorted = by?.sortValue && sort ? sortRows(rows, by.sortValue, sort.ascending) : rows;

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(wantedPage, pages - 1);
  const first = page * pageSize;
  const shown = sorted.slice(first, first + pageSize);

  const change = (next: Sort) => {
    setSort(next);
    setPage(0);
  };

  return (
    <>
      {sortable.length > 0 && (
        <div className="field d-sortphone">
          <label className="field__label" htmlFor={sortId}>
            Sort by
          </label>
          <select
            id={sortId}
            className="field__input"
            value={sort ? `${sort.key}|${sort.ascending ? 'up' : 'down'}` : ''}
            onChange={e => {
              const [key, dir] = e.target.value.split('|');
              change({ key: key!, ascending: dir === 'up' });
            }}
          >
            {!sort && <option value="">Choose</option>}
            {sortable.flatMap(c => {
              const [up, down] = c.date
                ? ['oldest first', 'newest first']
                : c.numeric
                  ? ['low to high', 'high to low']
                  : ['A to Z', 'Z to A'];
              const options = [
                <option key={`${c.key}-up`} value={`${c.key}|up`}>{`${c.title}, ${up}`}</option>,
                <option key={`${c.key}-down`} value={`${c.key}|down`}>{`${c.title}, ${down}`}</option>,
              ];
              return c.date || c.numeric ? options.reverse() : options;
            })}
          </select>
        </div>
      )}

      <div className="d-tablewrap">
        <table className="d-table" aria-label={label}>
          <thead>
            <tr>
              {columns.map(c => {
                const active = sort?.key === c.key && Boolean(c.sortValue);
                return (
                  <th
                    key={c.key}
                    scope="col"
                    data-numeric={c.numeric || undefined}
                    aria-sort={active ? (sort!.ascending ? 'ascending' : 'descending') : undefined}
                  >
                    {c.sortValue ? (
                      <button
                        type="button"
                        onClick={() =>
                          change({
                            key: c.key,
                            // Numbers and dates are most useful largest first; names A to Z.
                            ascending: active ? !sort!.ascending : !(c.numeric || c.date),
                          })
                        }
                      >
                        {c.title}
                        <Icon
                          name={active ? (sort!.ascending ? 'ascending' : 'descending') : 'sort'}
                          size={16}
                        />
                      </button>
                    ) : (
                      c.title
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map(row => (
              <tr
                key={rowKey(row)}
                data-link={rowHref ? true : undefined}
                onClick={
                  rowHref &&
                  (e => {
                    // The cell's own links and buttons keep their behaviour, and dragging to
                    // select a title must not open the page.
                    if ((e.target as HTMLElement).closest('a,button,input,select')) return;
                    if (window.getSelection()?.toString()) return;
                    navigate(rowHref(row));
                  })
                }
              >
                {columns.map(c => (
                  <td
                    key={c.key}
                    data-label={c.title}
                    data-numeric={c.numeric || undefined}
                    data-date={c.date || undefined}
                  >
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="d-pager">
          <span>
            {first + 1}–{first + shown.length} of {sorted.length}
          </span>
          <span className="d-row">
            <Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={page === pages - 1}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </span>
        </div>
      )}
    </>
  );
}
