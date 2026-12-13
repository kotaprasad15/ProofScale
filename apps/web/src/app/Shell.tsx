import { Activity, Bell, FileText, LayoutDashboard, LogOut, Menu, Plus, Search, Settings as SettingsIcon, SlidersHorizontal, Target, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Dialog as AriaDialog, Modal, ModalOverlay } from 'react-aria-components';
import type { InAppToast } from '../hooks/useNotifications';
import { Link, useRouter } from '../lib/router';
import { pathForTab, type AppTab, type Route } from '../lib/routes';
import { BrandLogo, ThemeToggle } from '../ui/Brand';
import { IconButton } from '../ui/Button';
import { trpc } from '../utils/trpc';
import { useCan, useWorkspace } from './context';
import { CommandPalette } from './shell/CommandPalette';
import { NotificationsPanel } from './shell/NotificationsPanel';
import { LiveRunUpdates } from './shell/LiveRunUpdates';
import { RunIndicator } from './shell/RunIndicator';

type AppRoute = Extract<Route, { kind: 'app' }>;

export const NAV: Array<{ tab: AppTab; label: string; icon: typeof Activity }> = [
  { tab: 'overview', label: 'Overview', icon: LayoutDashboard },
  { tab: 'targets', label: 'Targets', icon: Target },
  { tab: 'plans', label: 'Plans', icon: SlidersHorizontal },
  { tab: 'runs', label: 'Runs', icon: Activity },
  { tab: 'reports', label: 'Reports', icon: FileText },
];

function useVisibleNav() {
  const can = useCan();
  return NAV.filter(item => (item.tab === 'targets' ? can('manageTargets') : item.tab === 'plans' ? can('viewProject') : true));
}

function roleLabel(role: string | null) {
  if (!role) return 'Member';
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function Sidebar({ route, onNavigate }: { route: AppRoute; onNavigate?: () => void }) {
  const workspace = useWorkspace();
  const can = useCan();
  const nav = useVisibleNav();
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const primary = can('editTestPlans')
    ? { to: '/plans/new', label: 'New test' }
    : { to: '/runs', label: 'Run a test' };

  return (
    <div className="sidebar__inner">
      <Link to="/" className="sidebar__brand" aria-label="Ratecap home" onClick={onNavigate}>
        <BrandLogo height={26} />
      </Link>

      {workspace.organizations.length > 1 ? (
        <label className="sidebar__workspace">
          <span className="sr-only">Workspace</span>
          <select
            className="select"
            value={workspace.orgId ?? ''}
            disabled={switching}
            onChange={async event => {
              setSwitchError(null);
              setSwitching(true);
              try {
                await workspace.switchOrg(event.target.value);
              } catch (error) {
                setSwitchError(error instanceof Error ? error.message : 'Could not switch workspace.');
              } finally {
                setSwitching(false);
              }
            }}
          >
            {workspace.organizations.map(org => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
          {switchError && (
            <span className="field__error" role="alert">
              {switchError}
            </span>
          )}
        </label>
      ) : (
        <p className="sidebar__org" title={workspace.orgName}>
          {workspace.orgName}
        </p>
      )}

      <Link to={primary.to} className="btn btn--primary btn--block sidebar__cta" onClick={onNavigate}>
        <Plus size={16} aria-hidden="true" />
        {primary.label}
      </Link>

      <nav className="sidebar__nav" aria-label="Workspace">
        {nav.map(({ tab, label, icon: Icon }) => (
          <Link
            key={tab}
            to={pathForTab(tab)}
            className="nav-item"
            aria-current={route.tab === tab ? 'page' : undefined}
            onClick={onNavigate}
          >
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        ))}
      </nav>

      <div className="sidebar__foot">
        <Link to="/settings" className="nav-item" aria-current={route.tab === 'settings' ? 'page' : undefined} onClick={onNavigate}>
          <SettingsIcon size={18} aria-hidden="true" />
          <span>Settings</span>
        </Link>
        <div className="account">
          <span className="account__avatar" aria-hidden="true">
            {(workspace.displayName || workspace.userEmail).slice(0, 2).toUpperCase()}
          </span>
          <span className="account__text">
            <strong title={workspace.userEmail}>{workspace.displayName || workspace.userEmail.split('@')[0]}</strong>
            <span>{roleLabel(workspace.orgRole)}</span>
          </span>
          <ThemeToggle />
          <IconButton label="Sign out" onClick={workspace.logout}>
            <LogOut size={17} />
          </IconButton>
        </div>
      </div>
    </div>
  );
}

function KillSwitchBanner() {
  const status = trpc.system.killSwitchStatus.useQuery(undefined, { refetchInterval: 30_000 });
  const { isPlatformAdmin } = useWorkspace();
  if (!status.data?.enabled) return null;
  return (
    <div className="halt-banner" role="alert">
      <strong>Testing is halted.</strong>
      <span>
        The kill switch is on, so new and scheduled runs cannot start.
        {status.data.reason ? ` Reason: ${status.data.reason}.` : ''}
      </span>
      {isPlatformAdmin && (
        <Link to="/settings?section=safety" className="halt-banner__link">
          Review in Settings
        </Link>
      )}
    </div>
  );
}

function Toasts({ toasts, onDismiss }: { toasts: InAppToast[]; onDismiss: (id: string) => void }) {
  const { navigate } = useRouter();
  return (
    <div className="toasts" aria-live="polite" aria-relevant="additions">
      {toasts.slice(0, 3).map(toast => (
        <div className="toast" key={toast.id} style={toast.severity === 'critical' ? { borderLeftColor: 'var(--bad)' } : undefined}>
          <div>
            <strong>{toast.title}</strong>
            <p>{toast.body}</p>
            {toast.linkUrl && (
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  onDismiss(toast.id);
                  navigate(toast.linkUrl!);
                }}
              >
                Open
              </button>
            )}
          </div>
          <IconButton label="Dismiss notification" onClick={() => onDismiss(toast.id)}>
            <X size={15} />
          </IconButton>
        </div>
      ))}
    </div>
  );
}

export function Shell({
  route,
  children,
  toasts,
  onDismissToast,
}: {
  route: AppRoute;
  children: ReactNode;
  toasts: InAppToast[];
  onDismissToast: (id: string) => void;
}) {
  const workspace = useWorkspace();
  const can = useCan();
  const nav = useVisibleNav();
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notifications = trpc.notifications.list.useQuery({ orgId: workspace.orgId || undefined, limit: 30 }, { refetchInterval: 30_000 });
  const unread = notifications.data?.unreadCount ?? 0;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(open => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const phoneTabs = nav.filter(item => item.tab !== 'plans');
  const newTestTarget = can('editTestPlans') ? '/plans/new' : '/runs';

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <aside className="sidebar" aria-label="Workspace navigation">
        <Sidebar route={route} />
      </aside>

      <div className="app__stage">
        <header className="topbar">
          <IconButton label="Open menu" className="topbar__menu" onClick={() => setMenuOpen(true)}>
            <Menu size={20} />
          </IconButton>
          <Link to="/dashboard" className="topbar__brand" aria-label="Overview">
            <BrandLogo height={22} />
          </Link>
          <button type="button" className="search-trigger" onClick={() => setPaletteOpen(true)}>
            <Search size={16} aria-hidden="true" />
            <span>Jump to a page or action</span>
            <kbd aria-hidden="true">⌘K</kbd>
          </button>
          <div className="topbar__tools">
            <LiveRunUpdates />
            <RunIndicator />
            <IconButton label="Search" className="topbar__search-icon" onClick={() => setPaletteOpen(true)}>
              <Search size={19} />
            </IconButton>
            <button
              type="button"
              className="icon-btn bell"
              aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
              title="Notifications"
              onClick={() => setNotificationsOpen(true)}
            >
              <Bell size={19} />
              {unread > 0 && <span className="bell__count">{unread > 9 ? '9+' : unread}</span>}
            </button>
          </div>
        </header>

        <KillSwitchBanner />
        {workspace.isDemo && (
          <div className="demo-strip" role="note">
            <span>
              <strong>Demo workspace.</strong> Sample data; changes and test traffic are turned off.
            </span>
            <button type="button" className="text-link" onClick={workspace.logout}>
              Leave demo
            </button>
          </div>
        )}

        <main id="main" className="app__main" tabIndex={-1}>
          {children}
        </main>
      </div>

      <nav className="tabbar" aria-label="Workspace">
        {phoneTabs.slice(0, 2).map(({ tab, label, icon: Icon }) => (
          <Link key={tab} to={pathForTab(tab)} className="tabbar__item" aria-current={route.tab === tab ? 'page' : undefined}>
            <Icon size={20} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        ))}
        <Link to={newTestTarget} className="tabbar__item tabbar__new" aria-current={route.tab === 'plans' ? 'page' : undefined}>
          <span className="tabbar__plus" aria-hidden="true">
            <Plus size={22} />
          </span>
          <span>{can('editTestPlans') ? 'New test' : 'Run'}</span>
        </Link>
        {phoneTabs.slice(2).map(({ tab, label, icon: Icon }) => (
          <Link key={tab} to={pathForTab(tab)} className="tabbar__item" aria-current={route.tab === tab ? 'page' : undefined}>
            <Icon size={20} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        ))}
      </nav>

      <ModalOverlay className="drawer-overlay" isOpen={menuOpen} isDismissable onOpenChange={setMenuOpen}>
        <Modal className="drawer drawer--start">
          <AriaDialog className="drawer__inner" aria-label="Workspace navigation">
            <IconButton label="Close menu" className="drawer__close" onClick={() => setMenuOpen(false)}>
              <X size={20} />
            </IconButton>
            <Sidebar route={route} onNavigate={() => setMenuOpen(false)} />
          </AriaDialog>
        </Modal>
      </ModalOverlay>

      <NotificationsPanel open={notificationsOpen} onClose={() => setNotificationsOpen(false)} query={notifications} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <Toasts toasts={toasts} onDismiss={onDismissToast} />
    </div>
  );
}
