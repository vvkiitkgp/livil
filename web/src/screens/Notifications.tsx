import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { useShell } from '../components/AppShell';
import { NotificationList } from '../dash/NotificationBell';
import { Card, EmptyState, ErrorState, LoadingRows, Note, PageHead } from '../dash/parts';
import type { NotificationsState } from '../data/useNotifications';

/** Everything the bell shows, and older. */
export function Notifications() {
  const { notifications, earn } = useShell();
  return (
    <div className="d-page">
      <PageHead
        title="Notifications"
        sub={
          earn
            ? 'Requests from sponsors, and news about your songs.'
            : 'Likes, comments and reposts on your songs, and new fans.'
        }
      />
      {notifications ? (
        <Feed {...notifications} />
      ) : (
        <Card>
          <EmptyState icon="bell" title="Not available yet">
            Your notifications are in the Livil app for now.
          </EmptyState>
        </Card>
      )}
    </div>
  );
}

/** The list itself. Opening it reads what it shows. */
export function Feed({
  status,
  items,
  unread,
  markSeen,
  refresh,
  loadOlder,
  emptyText = 'When people like, comment on or repost your songs, or become fans, it shows here.',
}: NotificationsState & { emptyText?: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // Unlike the bell, one that arrives while the page is open is read straight away. Not in a
  // background tab: returning to it reloads the list, which runs this again.
  useEffect(() => {
    if (unread > 0 && !document.hidden) markSeen({ keepDots: true });
  }, [items, unread, markSeen]);

  if (status === 'loading') return <LoadingRows />;
  if (status === 'error') return <ErrorState what="your notifications" onRetry={refresh} />;

  const more = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await loadOlder?.();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card flush>
        {items.length === 0 ? (
          <EmptyState icon="bell" title={loadOlder ? 'Nothing recent' : 'No notifications yet'}>
            {emptyText}
          </EmptyState>
        ) : (
          <NotificationList items={items} />
        )}
      </Card>
      {failed && (
        <Note tone="bad" title="We couldn't load older notifications" role="alert">
          Check your connection and try again.
        </Note>
      )}
      {loadOlder && (
        <div>
          <Button onClick={() => void more()} disabled={busy}>
            {busy ? 'Loading…' : 'Show older'}
          </Button>
        </div>
      )}
    </>
  );
}
