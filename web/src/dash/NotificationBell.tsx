import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { Popover } from './Popover';

export type NotificationItem = {
  id: string;
  icon: IconName;
  tone?: 'good' | 'bad' | 'info';
  title: string;
  text?: string;
  when: string;
  to: string;
  unread: boolean;
};

/** The rows, shared by the bell's dropdown and a full notifications page. */
export function NotificationList({
  items,
  onOpen,
}: {
  items: readonly NotificationItem[];
  onOpen: (item: NotificationItem) => void;
}) {
  return (
    <ul className="d-notes">
      {items.map(n => (
        <li key={n.id}>
          <Link to={n.to} onClick={() => onOpen(n)} data-unread={n.unread || undefined}>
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
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The bell for the top bar. Looks only: it is not in `AppShell` yet, because nothing reads
 * notifications on the web. Whoever wires it up passes the data and puts it behind a flag.
 */
export function NotificationBell({
  items,
  unread,
  allTo,
  onOpen,
}: {
  /** The latest few. */
  items: readonly NotificationItem[];
  unread: number;
  allTo: string;
  onOpen: (item: NotificationItem) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      panelClassName="d-drop--wide"
      trigger={props => (
        <button
          type="button"
          className="d-iconbtn"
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
      {items.length === 0 ? (
        <p className="d-drop__empty">Likes, comments, reposts and new fans show here.</p>
      ) : (
        <NotificationList
          items={items}
          onOpen={n => {
            setOpen(false);
            onOpen(n);
          }}
        />
      )}
    </Popover>
  );
}
