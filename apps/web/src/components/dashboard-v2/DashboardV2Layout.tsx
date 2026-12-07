import { useRef, useState } from 'react';
import { UNSAFE_PortalProvider } from 'react-aria';
import { Activity, PanelLeftClose, PanelLeftOpen, ArrowUpRight, Bell, CalendarClock, FileText, LayoutDashboard, LogOut, Menu, Search, Settings, ShieldCheck, SlidersHorizontal, Target, Users } from 'lucide-react';
import type { LayoutProps } from './types';
import { BrandLogo } from '../BrandLogo';
import { KillSwitchView } from '../KillSwitchView';
import { DynamicIsland } from '../navigation/DynamicIsland';
import { RunStatusProvider, useRunStatus } from '../navigation/RunStatusContext';
import { ThemeToggle } from '../../motion/ThemeToggle';
import { getDemoRole } from '../../demo/session';
import { trpc } from '../../utils/trpc';
import { WaveDots } from '../ui/WaveDots';
import { Button } from './boardui/components/base/buttons/button';
import { Avatar } from './boardui/components/base/avatar/avatar';
import { Chip } from './boardui/components/base/badges/chip';
import { Select, SelectItem } from './boardui/components/base/select/select';
import { Breadcrumb, BreadcrumbItem } from './boardui/components/base/breadcrumb/breadcrumb';
import { CommandPalette, CommandPaletteItem, CommandPaletteSection } from './boardui/components/base/command-palette/command-palette';
import { Drawer, DrawerHeader, DrawerBody } from './boardui/components/base/drawer/drawer';
import { NotificationCenter } from './boardui/components/application/notification-center/notification-center';
import './boardui.generated.css';
import '../dashboard/shared.css';
import './dashboard-v2.css';

const NAV = [
  { id: 'projects', label: 'Overview', icon: LayoutDashboard, group: 'Workspace' },
  { id: 'targets', label: 'Targets', icon: Target, group: 'Workspace' },
  { id: 'plans', label: 'Test plans', icon: SlidersHorizontal, group: 'Workspace' },
  { id: 'runs', label: 'Runs', icon: Activity, group: 'Workspace' },
  { id: 'reports', label: 'Reports', icon: FileText, group: 'Insights' },
  { id: 'history', label: 'History', icon: Search, group: 'Insights' },
  { id: 'schedules', label: 'Schedules', icon: CalendarClock, group: 'Insights' },
  { id: 'organization', label: 'Team', icon: Users, group: 'Manage' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'Manage' },
] as const;

function V2Shell({ children, activeTab = 'projects', onTabChange, organizations = [], activeOrgId, orgRole, permissions, userEmail, onSelectOrg, onLogout, onGoHome, toasts, onDismissToast, onNavigate, canControlKillSwitch }: LayoutProps) {
  const [palette, setPalette] = useState(false);
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('ratecap_sidebar_collapsed') === 'true'; } catch { return false; } });
  const toggleSidebar = () => setCollapsed(value => { const next = !value; try { localStorage.setItem('ratecap_sidebar_collapsed', String(next)); } catch {} return next; });
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const overlays = useRef<HTMLDivElement>(null);
  const { run } = useRunStatus();
  const demoRole = getDemoRole();
  const notifications = trpc.notifications.list.useQuery({ orgId: activeOrgId || undefined, limit: 30 }, { refetchInterval: 30_000 });
  const utils = trpc.useUtils();
  const markRead = trpc.notifications.markRead.useMutation({ onSuccess: () => { void utils.notifications.list.invalidate(); } });
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [switchingWorkspace, setSwitchingWorkspace] = useState(false);
  const items = notifications.data?.items ?? [];
  const visible = NAV.filter(item => item.id === 'targets' ? permissions?.manageTargets !== false : ['plans', 'schedules'].includes(item.id) ? permissions?.viewProject !== false : true);
  const current = NAV.find(item => item.id === activeTab)?.label ?? 'Overview';
  const workspace = organizations.find(org => org.id === activeOrgId)?.name ?? 'Workspace';
  const navigate = (tab: string) => { onTabChange?.(tab); setMobileMenu(false); };
  const initials = (userEmail?.split('@')[0] ?? 'RC').slice(0, 2).toUpperCase();

  const sidebar = <>
    <div className="v2-brand-row"><BrandLogo onClick={onGoHome}/><Button variant="ghost" iconOnly className="v2-sidebar-toggle" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} aria-controls="dashboard-sidebar" onClick={toggleSidebar}>{collapsed ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}</Button></div>
    <div className="v2-workspace-picker"><Select aria-label="Switch workspace" selectedKey={activeOrgId ?? organizations[0]?.id ?? null} isDisabled={switchingWorkspace || !organizations.length} onSelectionChange={key => { void switchWorkspace(String(key)); }} className="v2-workspace-select">{organizations.map(org => <SelectItem key={org.id} id={org.id} textValue={org.name}><span className="v2-workspace-option"><Avatar size="sm" initials={org.name.slice(0, 2).toUpperCase()}/><span>{org.name}</span></span></SelectItem>)}</Select>{switchingWorkspace && <WaveDots label="Switching workspace"/>}</div>
    <Button variant="secondary" className="v2-search-trigger" aria-label="Quick search" title="Quick search" onClick={() => { setMobileMenu(false); setPalette(true); }}><Search size={15}/><span>Quick search</span><kbd>⌘ K</kbd></Button>
    <nav className="v2-nav" aria-label="Workspace navigation">{['Workspace', 'Insights', 'Manage'].map(group => <div key={group}><p className="v2-nav-label">{group}</p>{visible.filter(item => item.group === group).map(({ id, label, icon: Icon }) => <Button key={id} variant="ghost" className={`v2-nav-item${activeTab === id ? ' v2-selected' : ''}`} aria-label={label} title={label} aria-current={activeTab === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon size={17}/><span>{label}</span>{activeTab === id && <span className="v2-nav-indicator"/>}</Button>)}</div>)}</nav>
    <div className="v2-sidebar-foot"><div className="v2-user"><Avatar initials={initials}/><div><strong>{userEmail?.split('@')[0] ?? 'Operator'}</strong><span>{orgRole ?? 'Workspace member'}</span></div><Button variant="ghost" iconOnly aria-label="Sign out" onClick={onLogout}><LogOut size={16}/></Button></div></div>
  </>;

  async function notificationAction(id: string) {
    setNotificationError(null);
    const item = items.find(entry => entry.id === id);
    try {
      if (item && !item.isRead) await markRead.mutateAsync({ id });
      if (item?.linkUrl) { setNotificationsOpen(false); onNavigate?.(item.linkUrl); }
    } catch (error) { setNotificationError(error instanceof Error ? error.message : 'Could not update the notification.'); }
  }

  async function markAllNotificationsRead() {
    setNotificationError(null);
    try { await markRead.mutateAsync({ orgId: activeOrgId || undefined, all: true }); }
    catch (error) { setNotificationError(error instanceof Error ? error.message : 'Could not mark notifications read.'); }
  }

  async function switchWorkspace(id: string) {
    if (id === activeOrgId || !onSelectOrg) return;
    setWorkspaceError(null);
    setSwitchingWorkspace(true);
    try { await onSelectOrg(id); }
    catch (error) { setWorkspaceError(error instanceof Error ? error.message : 'Could not switch workspace.'); }
    finally { setSwitchingWorkspace(false); }
  }

  return <div className={`dashboard-v2${collapsed ? ' is-collapsed' : ''}`}>
    <UNSAFE_PortalProvider getContainer={() => overlays.current ?? document.body}>
      <a href="#v2-main" className="skip-link">Skip to workspace</a>
      <aside id="dashboard-sidebar" className="v2-sidebar">{sidebar}</aside>
      <div className="v2-stage">
        <header className="v2-header"><div className="v2-header-leading"><Button variant="ghost" className="v2-mobile-menu" aria-label="Open navigation" onClick={() => setMobileMenu(true)}><Menu size={19}/><span>Menu</span></Button><Breadcrumb><BreadcrumbItem onClick={() => navigate('projects')}>{workspace}</BreadcrumbItem><BreadcrumbItem current>{current}</BreadcrumbItem></Breadcrumb></div><div className="v2-header-tools"><ThemeToggle compact/><Button variant="secondary" iconOnly aria-label={`Notifications (${notifications.data?.unreadCount ?? 0} unread)`} onClick={() => setNotificationsOpen(true)}><Bell size={16}/>{!!notifications.data?.unreadCount && <span className="v2-unread-dot"/>}</Button></div></header>
        <div className="v2-run-island"><DynamicIsland dashboard section={demoRole ? `Demo · ${current}` : current} run={run} onHome={onGoHome} onReport={id => onNavigate?.(`/reports?runId=${id}`)} toast={toasts?.[0]} onDismissToast={onDismissToast} onNavigate={onNavigate} links={visible.filter(item => ['targets', 'runs', 'reports'].includes(item.id)).map(item => ({ label: item.label, action: () => navigate(item.id) }))} actionLabel="New check" onAction={permissions?.viewProject === false ? undefined : () => navigate('plans')}/></div>
        <main id="v2-main" className="v2-main" tabIndex={-1}>
          {workspaceError && <p className="v2-error" role="alert">{workspaceError}</p>}
          {demoRole && <div className="v2-demo-note"><div><span className="v2-small-dot"/><strong>Demo workspace</strong><span>· {demoRole === 'owner' ? 'Org Owner' : 'QA Tester'}</span><p>Sample data. Changes and test traffic are disabled.</p></div><Button size="small" variant="ghost" onClick={onLogout}>Exit demo <ArrowUpRight size={13}/></Button></div>}
          <div className={activeTab === 'projects' ? undefined : 'v2-feature-page'}>{children}</div>
          <div className="v2-page-footer"><span>RATECAP / APPLICATION READINESS</span><span>Bounded load. Deterministic evidence.</span></div>
        </main>
      </div>
      <footer className="v2-safety"><div><ShieldCheck size={16}/><span><strong>Authorization & limits enforced</strong><small>Only targets you have permission to test.</small></span></div><KillSwitchView compact canControl={canControlKillSwitch}/></footer>
      <CommandPalette isOpen={palette} onOpenChange={setPalette} placeholder="Jump to a page…" aria-label="Search Ratecap" onAction={key => navigate(String(key))}><CommandPaletteSection title="Your workspace">{visible.map(({ id, label, icon }) => <CommandPaletteItem key={id} id={id} icon={icon} description={id === 'projects' ? 'Mission control' : `Open ${label.toLowerCase()}`}>{label}</CommandPaletteItem>)}</CommandPaletteSection></CommandPalette>
      <Drawer placement="start" isOpen={mobileMenu} onOpenChange={setMobileMenu} className="v2-mobile-drawer"><DrawerHeader title="Workspace navigation"/><DrawerBody>{sidebar}</DrawerBody></Drawer>
      <Drawer placement="end" size="lg" isOpen={notificationsOpen} onOpenChange={setNotificationsOpen}><DrawerHeader title="Your activity" description="Run completions, readiness changes and workspace updates."/><DrawerBody>{notifications.isLoading ? <WaveDots label="Loading notifications"/> : notifications.isError ? <div className="v2-empty" role="alert"><p>Notifications could not be loaded.</p><Button variant="secondary" onClick={() => void notifications.refetch()}>Try again</Button></div> : <NotificationCenter title="Notifications" isUpdating={markRead.isPending} onMarkAllRead={() => { void markAllNotificationsRead(); }} notifications={items.map(item => ({ id: item.id, category: 'system', group: 'Workspace activity', title: item.title, description: item.body, timestamp: new Date(item.createdAt).toLocaleString(), unread: !item.isRead, status: 'neutral', actions: [{ id: 'open', label: item.linkUrl ? 'View details' : 'Mark read' }] }))} onAction={id => { void notificationAction(id); }}/>} {markRead.isPending && <WaveDots label="Updating notifications"/>}{notificationError && <p role="alert">{notificationError}</p>}</DrawerBody></Drawer>
      <div ref={overlays} id="v2-overlays"/>
    </UNSAFE_PortalProvider>
  </div>;
}

export function DashboardV2Layout(props: LayoutProps) {
  return <RunStatusProvider key={props.activeOrgId}><V2Shell {...props}/></RunStatusProvider>;
}
