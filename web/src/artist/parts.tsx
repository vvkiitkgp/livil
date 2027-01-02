/** Small pieces the sponsorship pages share. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ModalLayer } from '../components/ModalLayer';
import { StatusLabel, ButtonLink } from '../dash/parts';
import { Button } from '../components/Button';
import { AdOptionName } from '../sponsorship/parts';
import { adFileUrl } from '../sponsorship/rpc';
import type { RequestItem, SponsorshipRequest } from '../sponsorship/types';
import { byOption, cellLabel, STATUS, type ArtistMe, type Cell, type Status } from './rules';
import { Days } from './words';
import '../styles/artist.css';

/** An address for a private ad file. Null while it loads, `failed` when there is none. */
export function useAdFile(path: string | null): { url: string | null; failed: boolean } {
  const [state, setState] = useState<{ path: string; url: string | null; failed: boolean } | null>(null);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    adFileUrl(path).then(
      url => !cancelled && setState({ path, url, failed: false }),
      () => !cancelled && setState({ path, url: null, failed: true }),
    );
    return () => {
      cancelled = true;
    };
  }, [path]);
  return state !== null && state.path === path ? state : { url: null, failed: false };
}

/** The sponsor's logo, or the first letter of their name. */
export function SponsorMark({ request: r }: { request: SponsorshipRequest }) {
  const { url } = useAdFile(r.company_logo);
  return url ? (
    <img className="a-mark" src={url} alt="" />
  ) : (
    <span className="a-mark" aria-hidden="true">
      {r.company_name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

export function RequestStatus({ status }: { status: Status }) {
  const s = STATUS[status];
  return (
    <StatusLabel tone={s.tone} icon={s.icon}>
      {s.label}
    </StatusLabel>
  );
}

export function CellStatus({ cell, item }: { cell: Cell; item: RequestItem }) {
  const s = cellLabel(cell, item.price_paise === 0);
  return (
    <StatusLabel tone={s.tone} icon={s.icon}>
      {s.label}
    </StatusLabel>
  );
}

/** One line per ad option with its dates. */
export function OptionDates({ items }: { items: readonly RequestItem[] }) {
  return (
    <dl className="d-facts">
      {byOption(items).map(([option, list]) => (
        <div key={option}>
          <dt>
            <AdOptionName option={option} />
          </dt>
          <dd>
            <Days items={list} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A dialog with its own body. `ConfirmDialog` is for one sentence and a yes. */
export function Dialog({
  title,
  onClose,
  busy,
  actions,
  children,
}: {
  title: string;
  onClose: () => void;
  /** Nothing closes it while something is being sent. */
  busy?: boolean;
  actions: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => before?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) close.current();
      if (e.key === 'Tab' && panel.current) keepInside(e, panel.current);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy]);

  return (
    <ModalLayer>
      <div
        className="modal"
        onMouseDown={e => {
          if (e.target === e.currentTarget && !busy) onClose();
        }}
      >
        <div
          ref={panel}
          className="modal__panel a-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby={id}
          tabIndex={-1}
        >
          <h2 id={id}>{title}</h2>
          {children}
          <div className="a-dialog__actions">{actions}</div>
        </div>
      </div>
    </ModalLayer>
  );
}

/** Tab goes round inside `box` instead of out to the page behind it. */
export function keepInside(e: KeyboardEvent, box: HTMLElement) {
  const all = [...box.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input,select,textarea:not([disabled])')];
  const at = all.indexOf(document.activeElement as HTMLElement);
  if (all.length === 0) return;
  if (e.shiftKey ? at <= 0 : at === all.length - 1) {
    e.preventDefault();
    all[e.shiftKey ? all.length - 1 : 0]!.focus();
  }
}

/** Shown wherever a second sponsor for the same ad and day would need premium. */
export function PremiumDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      title="Take more than one sponsor"
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            Not now
          </Button>
          <ButtonLink to="/earn/premium" variant="primary">
            See premium
          </ButtonLink>
        </>
      }
    >
      <p className="hint">
        On the free plan, each ad on a song can have one sponsor a day. With premium you can accept
        as many as you like.
      </p>
      <p>Premium is not on sale yet.</p>
    </Dialog>
  );
}

export const isPremium = (me: ArtistMe | null, now = Date.now()) =>
  Boolean(me?.premium_until && Date.parse(me.premium_until) > now);

export const songKind = (kind: 'audio' | 'video') => (kind === 'audio' ? 'Audio song' : 'Video song');
