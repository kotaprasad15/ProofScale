import type { UserPermissions } from '@proofscale/shared';
import { Activity,CalendarClock,FileText,LayoutDashboard,LogOut,PlaySquare,Search,Settings,ShieldCheck,Target,Users } from 'lucide-react';
import { useEffect,useState,type ReactNode } from 'react';
import { getDemoRole } from '../demo/session';
import type { InAppToast } from '../hooks/useNotifications';
import { ThemeToggle } from '../motion/ThemeToggle';
import { BrandLogo } from './BrandLogo';
import { CommandPalette } from './CommandPalette';
import { KillSwitchView } from './KillSwitchView';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import './dashboard/dashboard.css';
import { DynamicIsland } from './navigation/DynamicIsland';
import { RunStatusProvider,useRunStatus } from './navigation/RunStatusContext';
import { NotificationBell } from './notifications/NotificationBell';
import { Button3D } from './ui/Button3D';
interface LayoutProps {
  children:ReactNode; activeTab?:string; onTabChange?:(tab:string)=>void;
  organizations?:Array<{id:string;name:string;slug:string;role:string}>; activeOrgId?:string|null; orgRole?:string|null;
  permissions?:UserPermissions; userEmail?:string; onSelectOrg?:(orgId:string)=>void; onLogout?:()=>void; onGoHome?:()=>void;
  toasts?:InAppToast[]; onDismissToast?:(id:string)=>void; onNavigate?:(path:string)=>void; canControlKillSwitch?:boolean;
}
const NAV = [
  {id:'projects',label:'Overview',icon:LayoutDashboard},{id:'targets',label:'Targets',icon:Target},{id:'runs',label:'Runs',icon:Activity},{id:'reports',label:'Reports',icon:FileText},
  {id:'plans',label:'Test plans',icon:PlaySquare},{id:'history',label:'History',icon:Search},{id:'schedules',label:'Schedules',icon:CalendarClock},{id:'organization',label:'Team',icon:Users},{id:'settings',label:'Settings',icon:Settings},
];
function MissionShell({ children,activeTab='projects',onTabChange,organizations=[],activeOrgId,orgRole,permissions,userEmail,onSelectOrg,onLogout,onGoHome,toasts,onDismissToast,onNavigate,canControlKillSwitch=false }:LayoutProps) {
  const [palette,setPalette]=useState(false);
  const { run }=useRunStatus();
  const demoRole = getDemoRole();
  useEffect(()=>{ const key=(e:KeyboardEvent)=>{ if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setPalette(v=>!v);} };window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key); },[]);
  const visible = NAV.filter(item => item.id==='targets' ? permissions?.manageTargets ?? true : ['plans','schedules'].includes(item.id) ? permissions?.viewProject ?? true : true);
  const section = NAV.find(item=>item.id===activeTab)?.label ?? 'Overview';
  return <div className="mission-shell"><a className="skip-link" href="#workspace-main">Skip to workspace</a>
    <aside className="mission-rail"><BrandLogo compact onClick={onGoHome}/><nav aria-label="Workspace">{visible.map(({id,label,icon:Icon})=><button key={id} className={activeTab===id?'rail-item active':'rail-item'} aria-label={label} aria-current={activeTab===id?'page':undefined} title={label} onClick={()=>onTabChange?.(id)}><Icon size={18}/><span>{label}</span></button>)}</nav><div className="rail-bottom"><button className="rail-item" onClick={()=>setPalette(true)} title="Search · Ctrl+K" aria-label="Open command palette"><Search size={18}/><span>Search</span></button><ThemeToggle/><button className="rail-item" onClick={onLogout} aria-label="Log out" title="Log out"><LogOut size={17}/></button></div></aside>
    <DynamicIsland section={demoRole ? `Demo · ${section}` : section} dashboard onHome={onGoHome} run={run} onReport={id=>onNavigate?.(`/reports?runId=${id}`)} toast={toasts?.[0]} onDismissToast={onDismissToast} onNavigate={onNavigate} links={visible.filter(item=>['targets','runs','reports','settings'].includes(item.id)).map(item=>({label:item.label,action:()=>onTabChange?.(item.id)}))} actionLabel="New check" onAction={permissions?.viewProject===false?undefined:()=>onTabChange?.('plans')}/>
    <div className="workspace-bar"><div className="workspace-picker"><WorkspaceSwitcher organizations={organizations} activeOrgId={activeOrgId} orgRole={orgRole} onSelectOrg={id=>onSelectOrg?.(id)}/></div><div className="workspace-tools"><span className="workspace-user">{userEmail}</span><button className="command-shortcut" onClick={()=>setPalette(true)} aria-label="Open command palette"><Search size={13}/><kbd>⌘ / Ctrl K</kbd></button><NotificationBell orgId={activeOrgId} onNavigate={onNavigate} onOpenSettings={()=>onTabChange?.('settings')}/></div></div>
    <main id="workspace-main" className="workspace-main">{demoRole && <section className="demo-banner" aria-label="Demo workspace"><div><strong>Demo workspace · {demoRole === 'owner' ? 'Org Owner' : 'QA Tester'}</strong><p>Sample data. Explore the dashboard, runs and reports. Changes and test traffic are disabled.</p></div><Button3D variant="ghost" onClick={onLogout}>Exit demo</Button3D></section>}{children}</main>
    <div className="safety-strip"><div className="safety-authorization"><ShieldCheck size={16}/><div><strong>Authorized workspace</strong><span>Target authorization & request limits enforced before every run</span></div></div><KillSwitchView compact canControl={canControlKillSwitch}/></div>
    <CommandPalette isOpen={palette} onClose={()=>setPalette(false)} onNavigate={tab=>onTabChange?.(tab)}/>
  </div>;
}
export function Layout(props:LayoutProps) { return <RunStatusProvider key={props.activeOrgId}><MissionShell {...props}/></RunStatusProvider>; }
