import type { inferRouterOutputs } from '@trpc/server';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from 'react-aria-components';
import { fmtRelative } from '../../lib/format';
import { useRouter } from '../../lib/router';
import { Button, IconButton } from '../../ui/Button';
import { Empty, LoadingBlock, Notice } from '../../ui/Feedback';
import { trpc } from '../../utils/trpc';
import type { AppRouter } from '../../../../server/src/routers/index';
import { useWorkspace } from '../context';

type NotificationList = inferRouterOutputs<AppRouter>['notifications']['list'];

interface NotificationsQuery {
  data?: NotificationList;
  isLoading: boolean;
  isError: boolean;
  refetch: () => Promise<unknown>;
}

export function NotificationsPanel({ open, onClose, query }: { open: boolean; onClose: () => void; query: NotificationsQuery }) {
  const { orgId } = useWorkspace();
  const { navigate } = useRouter();
  const utils = trpc.useUtils();
  const markRead = trpc.notifications.markRead.useMutation({ onSuccess: () => void utils.notifications.list.invalidate() });
  const [error, setError] = useState<string | null>(null);
  const items = query.data?.items ?? [];

  const openItem = async (item: (typeof items)[number]) => {
    setError(null);
    try {
      if (!item.isRead) await markRead.mutateAsync({ id: item.id });
      if (item.linkUrl) {
        onClose();
        navigate(item.linkUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the notification.');
    }
  };

  return (
    <ModalOverlay className="drawer-overlay" isOpen={open} isDismissable onOpenChange={isOpen => !isOpen && onClose()}>
      <Modal className="drawer drawer--end">
        <AriaDialog className="drawer__inner notifications">
          <div className="drawer__head">
            <Heading slot="title">Notifications</Heading>
            <IconButton label="Close notifications" onClick={onClose}>
              <X size={20} />
            </IconButton>
          </div>
          <p className="drawer__intro">Finished runs, readiness changes and workspace activity.</p>
          {error && <Notice tone="bad">{error}</Notice>}
          {query.isLoading ? (
            <LoadingBlock label="Loading notifications" />
          ) : query.isError ? (
            <Notice tone="bad" title="Notifications didn't load." actions={<Button size="sm" onClick={() => void query.refetch()}>Try again</Button>} />
          ) : items.length === 0 ? (
            <Empty title="You're all caught up">When a run finishes or a readiness score changes, it shows up here.</Empty>
          ) : (
            <>
              <div className="notifications__actions">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={markRead.isPending || !items.some(item => !item.isRead)}
                  onClick={async () => {
                    setError(null);
                    try {
                      await markRead.mutateAsync({ orgId: orgId || undefined, all: true });
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Could not mark notifications as read.');
                    }
                  }}
                >
                  Mark all as read
                </Button>
              </div>
              <ul className="notifications__list">
                {items.map(item => (
                  <li key={item.id}>
                    <button type="button" className={`notification${item.isRead ? '' : ' is-unread'}`} onClick={() => void openItem(item)}>
                      <span className="notification__title">{item.title}</span>
                      {item.body && <span className="notification__body">{item.body}</span>}
                      <span className="notification__time">{fmtRelative(item.createdAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
