import { useState, type ReactNode } from 'react';
import { ArrowUpRight, Plus } from 'lucide-react';
import { Button } from './boardui/components/base/buttons/button';
import { Tabs, TabList, Tab, TabPanel } from './boardui/components/base/tabs/tabs';
import { useV2WorkspaceData, V2Loading, V2RunsTable, V2TargetsTable } from './WorkspacePanels';

const PAGE_COPY: Record<string, { title: string; description: string; label: string }> = {
  targets: { title: 'Your testing perimeter.', description: 'Register, authorize and keep track of every target.', label: 'TARGETS' },
  runs: { title: 'Checks, under control.', description: 'Launch approved plans and follow every run through to evidence.', label: 'RUNS' },
  reports: { title: 'Evidence you can share.', description: 'Explore readiness results, compare runs and share the findings.', label: 'REPORTS' },
  plans: { title: 'Pressure, with a ceiling.', description: 'Define your request mix, load limits and readiness thresholds.', label: 'TEST PLANS' },
  history: { title: 'Readiness over time.', description: 'Follow the trend and investigate what changed between runs.', label: 'HISTORY' },
  schedules: { title: 'Confidence, on schedule.', description: 'Repeat bounded checks with the same safety controls.', label: 'SCHEDULES' },
  organization: { title: 'One team. Clear access.', description: 'Manage workspace membership, invitations and permissions.', label: 'TEAM' },
  settings: { title: 'Make it your workspace.', description: 'Your account, notifications and system preferences.', label: 'SETTINGS' },
};

export function DashboardV2Workspace({ section, projectId, children, onNavigate }: { section: string; projectId: string; children: ReactNode; onNavigate: (tab: string) => void }) {
  const [view, setView] = useState('primary');
  const copy = PAGE_COPY[section];
  if (!copy) return <>{children}</>;
  const tableSection = ['targets', 'runs', 'reports'].includes(section);
  return <div className="v2-workspace-page"><div className="v2-heading"><div><span className="v2-kicker">{copy.label}</span><h1>{copy.title}</h1><p>{copy.description}</p></div>{section === 'targets' ? <Button className="v2-button-3d" onClick={() => setView('secondary')}><Plus size={15}/>Register a target</Button> : section === 'runs' ? <Button className="v2-button-3d" onClick={() => onNavigate('plans')}>Create a test plan <ArrowUpRight size={14}/></Button> : null}</div>
    {tableSection ? <Tabs selectedKey={view} onSelectionChange={key => setView(String(key))} className="v2-workspace-tabs"><TabList aria-label={`${copy.label.toLowerCase()} views`}><Tab id="primary">{section === 'targets' ? 'All targets' : section === 'reports' ? 'All reports' : 'Live monitor'}</Tab><Tab id="secondary">{section === 'targets' ? 'Register & authorize' : section === 'reports' ? 'Compare runs' : 'Run history'}</Tab></TabList><TabPanel id="primary">{section === 'runs' ? <div className="v2-feature-body">{children}</div> : <WorkspaceTable section={section} projectId={projectId} onNavigate={onNavigate} onManage={() => setView('secondary')}/>}</TabPanel><TabPanel id="secondary">{section === 'runs' ? <WorkspaceTable section={section} projectId={projectId} onNavigate={onNavigate}/> : <div className="v2-feature-body">{children}</div>}</TabPanel></Tabs> : <div className="v2-feature-body">{children}</div>}
  </div>;
}

function WorkspaceTable({ section, projectId, onNavigate, onManage }: { section: string; projectId: string; onNavigate: (tab: string) => void; onManage?: () => void }) {
  const { targetsQuery, runsQuery } = useV2WorkspaceData(projectId);
  if (runsQuery.isLoading || section === 'targets' && targetsQuery.isLoading) return <V2Loading/>;
  if (runsQuery.isError || section === 'targets' && targetsQuery.isError) return <div className="v2-error" role="alert"><p>{runsQuery.error?.message ?? targetsQuery.error?.message}</p><Button variant="secondary" onClick={() => { void runsQuery.refetch(); void targetsQuery.refetch(); }}>Retry</Button></div>;
  return section === 'targets' ? <V2TargetsTable targets={targetsQuery.data ?? []} runs={runsQuery.data ?? []} onNavigate={onNavigate} onManage={onManage}/> : <V2RunsTable runs={runsQuery.data ?? []} onNavigate={onNavigate} title={section === 'reports' ? 'Readiness reports' : 'Run history'} reportsOnly={section === 'reports'}/>;
}
