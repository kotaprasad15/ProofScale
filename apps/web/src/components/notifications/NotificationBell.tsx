import {
AlertOctagon,
AlertTriangle,
Bell,
CheckCheck,
CheckCircle2,
ExternalLink,
Inbox,
Settings as SettingsIcon
} from "lucide-react";
import { useEffect,useRef,useState } from "react";
import { trpc } from "../../utils/trpc";
import { WaveDots } from '../ui/WaveDots';

interface NotificationBellProps {
  orgId?: string | null;
  onNavigate?: (path: string) => void;
  onOpenSettings?: () => void;
}

function formatRelativeTime(dateString: string | Date): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffInSeconds < 60) return "just now";
  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `${diffInHours}h ago`;
  const diffInDays = Math.floor(diffInHours / 24);
  return `${diffInDays}d ago`;
}

export function NotificationBell({ orgId, onNavigate, onOpenSettings }: NotificationBellProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [filterUnread, setFilterUnread] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const utils = trpc.useUtils();

  const listQuery = trpc.notifications.list.useQuery(
    {
      orgId: orgId || undefined,
      isRead: filterUnread ? false : undefined,
      limit: 30
    },
    {
      refetchInterval: 30_000 // Polling fallback
    }
  );

  const markReadMutation = trpc.notifications.markRead.useMutation({
    onSuccess: () => {
      utils.notifications.list.invalidate();
    }
  });

  const unreadCount = listQuery.data?.unreadCount || 0;
  const items = listQuery.data?.items || [];

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const handleMarkAllRead = async () => {
    await markReadMutation.mutateAsync({
      orgId: orgId || undefined,
      all: true
    });
  };

  const handleItemClick = async (notif: { id: string; isRead: boolean; linkUrl?: string | null }) => {
    if (!notif.isRead) {
      await markReadMutation.mutateAsync({ id: notif.id });
    }
    setIsOpen(false);
    if (notif.linkUrl) {
      if (onNavigate) {
        onNavigate(notif.linkUrl);
      } else {
        window.location.href = notif.linkUrl;
      }
    }
  };

  return <div className="notification-root" ref={dropdownRef} onKeyDown={event => {
    if (event.key === 'Escape') { setIsOpen(false); dropdownRef.current?.querySelector('button')?.focus(); }
  }}>
    <button className="icon-button notification-trigger" aria-label={`Notifications (${unreadCount} unread)`} aria-expanded={isOpen} aria-controls="notifications-panel" onClick={() => setIsOpen(!isOpen)}>
      <Bell size={17}/>{unreadCount > 0 && <span className="notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
    </button>
    {isOpen && <section id="notifications-panel" className="notification-panel" aria-label="Notifications">
      <header><h2>Notifications</h2><div>
        {unreadCount > 0 && <button className="text-action" onClick={handleMarkAllRead} disabled={markReadMutation.isPending}><CheckCheck size={14}/> Mark all read</button>}
        {onOpenSettings && <button className="icon-button" aria-label="Notification settings" onClick={()=>{setIsOpen(false);onOpenSettings();}}><SettingsIcon size={14}/></button>}
      </div></header>
      <div className="notification-filters" role="group" aria-label="Filter notifications"><button aria-pressed={!filterUnread} onClick={()=>setFilterUnread(false)}>All</button><button aria-pressed={filterUnread} onClick={()=>setFilterUnread(true)}>Unread only</button></div>
      <div className="notification-list">
        {listQuery.isLoading ? <div className="notification-empty"><WaveDots label="Loading notifications"/></div> : listQuery.isError ? <div className="notification-empty" role="alert"><p>Notifications could not be loaded.</p><button className="text-action" onClick={()=>listQuery.refetch()}>Try again</button></div> : items.length === 0 ? <div className="notification-empty"><Inbox size={24}/><strong>{filterUnread ? 'No unread notifications' : 'No notifications yet'}</strong><p>Run completions and readiness changes will appear here.</p></div> : items.map(notif => <button key={notif.id} className={`notification-item ${!notif.isRead ? 'unread' : ''}`} onClick={()=>handleItemClick(notif)}>
          {notif.severity === 'critical' ? <AlertOctagon size={17}/> : notif.severity === 'warning' ? <AlertTriangle size={17}/> : <CheckCircle2 size={17}/>}
          <span><strong>{notif.title}</strong><span>{notif.body}</span><small>{formatRelativeTime(notif.createdAt)}{notif.linkUrl && <span>View details <ExternalLink size={11}/></span>}</small></span>
        </button>)}
      </div>
    </section>}
  </div>;
}
