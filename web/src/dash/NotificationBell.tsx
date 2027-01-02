import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { Icon, type IconName } from './Icon';
import { Popover } from './Popover';
import { LoadingRows } from './parts';

export type NotificationItem = {
  id: string;
  icon: IconName;
  tone?: 'good' | 'bad' | 'info';
  title: string;
  text?: string;
  when: string;
  /** A page of the studio. */
  to?: string;
  /** A page outside it, opened in a new tab. Used when there is no `to`. */
  href?: string;
  unread: boolean;
};

function Row({ item: n }: { item: NotificationItem }) {
  return (
    <>
      <span className="d-notes__icon" data-tone={n.tone}>
        <Icon name={n.icon} />
      </span>
      <span className="d-notes__text">
        <b>{n.title}</b>
        {n.text && <span>{n.text}</span>}
        <span className="d-notes__when">{n.when}</span>
      </span>
      {n.unread && (
        <span className="d-notes__new">
          <span className="visually-hidden">New</span>
        </span>
      )}
    </>
  );
}

/** The rows, shared by the bell's dropdown and the full notifications page. */
export function NotificationList({
  items,
  onOpen,
}: {
  items: readonly NotificationItem[];
  onOpen?: () => void;
}) {
  return (
    <ul className="d-notes">
      {items.map(n => {
        const shared = { onClick: onOpen, 'data-unread': n.unread || undefined };
        return (
          <li key={n.id}>
            {n.to ? (
              <Link to={n.to} {...shared}>
                <Row item={n} />
              </Link>
            ) : n.href ? (
              <a href={n.href} target="_blank" rel="noreferrer" {...shared}>
                <Row item={n} />
              </a>
            ) : (
              <div {...shared}>
                <Row item={n} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The bell for the top bar. It only draws: `useNotifications` reads and marks as read. */
export function NotificationBell({
  status,
  items,
  unread,
  allTo,
  emptyText = 'Likes, comments, reposts and new fans show here.',
  onShow,
  onRetry,
}: {
  status: 'loading' | 'error' | 'ready';
  /** The latest few. */
  items: readonly NotificationItem[];
  unread: number;
  allTo: string;
  emptyText?: string;
  /** The list is on screen, so what it shows counts as read. */
  onShow: () => void;
  onRetry: () => void;
}) {
  const [open, setOpen] = useState(false);

  // Also runs when the list arrives after the bell was opened, but not for each one that
  // arrives later: those keep the number on the bell until it is opened again.
  useEffect(() => {
    if (open && status === 'ready') onShow();
  }, [open, status, onShow]);

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      panelClassName="d-drop--wide"
      trigger={props => (
        <button
          type="button"
          className="d-iconbtn"
          data-tour="bell"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
          {...props}
        >
          <Icon name="bell" />
          {unread > 0 && <span className="d-dot">{unread > 99 ? '99+' : unread}</span>}
        </button>
      )}
    >
      <div className="d-drop__head">
        <h2>Notifications</h2>
        <Link className="btn btn--ghost btn--md" to={allTo} onClick={() => setOpen(false)}>
          See all
        </Link>
      </div>
      {status === 'loading' ? (
        <div className="d-drop__empty">
          <LoadingRows rows={3} bare />
        </div>
      ) : status === 'error' ? (
        <div className="d-drop__empty" role="alert">
          <p>We couldn&apos;t load your notifications.</p>
          <Button onClick={onRetry}>Try again</Button>
        </div>
      ) : items.length === 0 ? (
        <p className="d-drop__empty">{emptyText}</p>
      ) : (
        <NotificationList items={items} onOpen={() => setOpen(false)} />
      )}
    </Popover>
  );
}
