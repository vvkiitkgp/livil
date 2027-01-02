/**
 * The shared dashboard parts: page header, cards, number cards, labels, notes, tabs, form
 * controls, and the empty / loading / error states. Styles: `src/styles/dash.css`.
 *
 * Every dashboard page is built from these, so a page never styles its own version.
 */
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { Icon, type IconName } from './Icon';

/** Title, one line of explanation, and the page's main actions on the right. */
export function PageHead({
  title,
  sub,
  back,
  children,
}: {
  title: string;
  sub?: ReactNode;
  back?: { to: string; label: string };
  children?: ReactNode;
}) {
  return (
    <header className="d-head">
      <div className="d-head__text">
        {back && (
          <Link className="d-back" to={back.to}>
            <Icon name="left" size={16} />
            {back.label}
          </Link>
        )}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children && <div className="d-head__actions">{children}</div>}
    </header>
  );
}

/** A link that looks like a `Button`. */
export function ButtonLink({
  to,
  variant = 'secondary',
  icon,
  children,
  className,
}: {
  to: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  icon?: IconName;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link className={['btn', `btn--${variant}`, 'btn--md', className].filter(Boolean).join(' ')} to={to}>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </Link>
  );
}

export function Card({
  title,
  side,
  tone,
  flush,
  className,
  children,
}: {
  title?: ReactNode;
  /** Sits opposite the title. */
  side?: ReactNode;
  tone?: 'danger';
  /** No inner padding, for lists that run edge to edge. */
  flush?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={['d-card', className].filter(Boolean).join(' ')}
      data-tone={tone}
      data-flush={flush || undefined}
    >
      {(title || side) && (
        <div className="d-card__head">
          {title && <h2>{title}</h2>}
          {side}
        </div>
      )}
      {children}
    </section>
  );
}

export type Stat = { label: string; value: number | string | null; sub?: ReactNode };

/** The row of number cards. A null value is still loading. */
export function StatCards({ stats }: { stats: Stat[] }) {
  return (
    <dl className="d-stats">
      {stats.map(s => (
        <div className="d-stat" key={s.label}>
          <dt>{s.label}</dt>
          <dd>
            {s.value === null ? (
              <span className="d-sk d-stat__sk" aria-label="Loading" />
            ) : typeof s.value === 'number' ? (
              s.value.toLocaleString()
            ) : (
              s.value
            )}
          </dd>
          {s.sub && <dd className="d-stat__sub">{s.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

export type Tone = 'neutral' | 'good' | 'wait' | 'bad' | 'info';

/** A status label. Always words, never colour alone. */
export function StatusLabel({
  tone = 'neutral',
  icon,
  children,
}: {
  tone?: Tone;
  icon?: IconName;
  children: ReactNode;
}) {
  return (
    <span className="d-label" data-tone={tone}>
      {icon && <Icon name={icon} size={14} />}
      {children}
    </span>
  );
}

/** A message inside the page: a success, a warning, something that needs attention. */
export function Note({
  tone = 'info',
  icon,
  title,
  action,
  role,
  children,
}: {
  tone?: 'info' | 'good' | 'warn' | 'bad';
  icon?: IconName;
  title?: ReactNode;
  action?: ReactNode;
  role?: 'status' | 'alert';
  children?: ReactNode;
}) {
  return (
    <div className="d-note" data-tone={tone} role={role}>
      <Icon name={icon ?? (tone === 'good' ? 'check' : tone === 'info' ? 'info' : 'warning')} />
      <div className="d-note__text">
        {title && <b>{title}</b>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  );
}

/** "Nothing here", with what would fill it and the button that does. */
export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: IconName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="d-state">
      <Icon name={icon} size={36} />
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/**
 * A failed load. Never show an empty state or zeros instead: an artist who reads "0 plays"
 * during an outage believes it.
 */
export function ErrorState({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <section className="d-card" role="alert">
      <EmptyState
        icon="warning"
        title={`We couldn't load ${what}`}
        action={<Button onClick={onRetry}>Try again</Button>}
      >
        Nothing is lost. Check your connection and try again.
      </EmptyState>
    </section>
  );
}

/** Grey rows while a list loads. */
export function LoadingRows({ rows = 5, bare }: { rows?: number; bare?: boolean }) {
  return (
    <div
      className={bare ? 'd-loading' : 'd-card d-loading'}
      role="status"
      aria-label="Loading"
    >
      {Array.from({ length: rows }, (_, i) => (
        <div className="d-loading__row" key={i}>
          <span className="d-sk d-loading__art" />
          <span className="d-loading__lines">
            <span className="d-sk" style={{ width: `${Math.max(24, 60 - i * 7)}%` }} />
            <span className="d-sk" style={{ width: `${Math.max(14, 34 - i * 3)}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}

type Option<K extends string> = { key: K; label: string; count?: number };

/** Filters one list. Pressed buttons rather than ARIA tabs: they do not own separate panels. */
export function Tabs<K extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly Option<K>[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <div className="d-tabs" role="group" aria-label={label}>
      {options.map(o => (
        <button
          key={o.key}
          type="button"
          aria-pressed={o.key === value}
          onClick={() => onChange(o.key)}
        >
          {o.label}
          {o.count !== undefined && <span className="d-count">{o.count.toLocaleString()}</span>}
        </button>
      ))}
    </div>
  );
}

/** A small joined set of choices, such as a date range. */
export function Segmented<K extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly Option<K>[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <div className="d-seg" role="group" aria-label={label}>
      {options.map(o => (
        <button
          key={o.key}
          type="button"
          aria-pressed={o.key === value}
          onClick={() => onChange(o.key)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SearchField({
  label,
  value,
  onChange,
}: {
  /** Used as both the placeholder and the accessible name. */
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="d-search">
      <Icon name="search" />
      <input
        type="search"
        className="field__input"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    </div>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="field__input"
        value={value}
        disabled={disabled}
        onChange={e => onChange(e.target.value)}
      >
        {options.map(o => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function CheckField({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="d-check">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span>
        {label} {hint && <span className="hint">{hint}</span>}
      </span>
    </label>
  );
}

/** Label and value pairs, such as a file's size and length. */
export function Facts({ items }: { items: readonly [label: string, value: ReactNode][] }) {
  return (
    <dl className="d-facts">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Cover, title and one quiet line: how a song looks in every table. */
export function SongCell({
  title,
  coverUrl,
  sub,
  to,
}: {
  title: string;
  coverUrl: string | null;
  sub?: ReactNode;
  to?: string;
}) {
  return (
    <div className="d-song">
      {coverUrl ? (
        <img src={coverUrl} alt="" loading="lazy" />
      ) : (
        <span className="d-song__empty">
          <Icon name="music" />
        </span>
      )}
      <div>
        {to ? <Link to={to}>{title}</Link> : <b>{title}</b>}
        {sub && <span>{sub}</span>}
      </div>
    </div>
  );
}
