import { Link } from '../../lib/router';
import { useCan, useWorkspace } from '../context';
import { AccountSection } from './settings/Account';
import { AlertsSection, NotificationsSection } from './settings/Notifications';
import { PolicySection } from './settings/Policy';
import { SafetySection } from './settings/Safety';
import { TeamSection } from './settings/Team';

type SectionKey = 'account' | 'notifications' | 'alerts' | 'team' | 'policy' | 'safety';

export function Settings({ params }: { params: Record<string, string> }) {
  const { isPlatformAdmin, orgName } = useWorkspace();
  const can = useCan();
  const sections: Array<{ key: SectionKey; label: string; note: string }> = [
    { key: 'account', label: 'Account', note: 'Name, password and appearance' },
    { key: 'notifications', label: 'Notifications', note: 'What reaches you, and where' },
    ...(can('manageMembers') ? [{ key: 'alerts' as const, label: 'Workspace alerts', note: 'Events that notify the team' }] : []),
    { key: 'team', label: 'Team', note: `People in ${orgName}` },
    { key: 'policy', label: 'Release policy', note: 'Pass rules and baselines per plan' },
    ...(isPlatformAdmin ? [{ key: 'safety' as const, label: 'Safety', note: 'Kill switch and platform limits' }] : []),
  ];
  const active = sections.find(section => section.key === params.section)?.key ?? 'account';

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Your account, how Ratecap reaches you, and the rules your team releases by.</p>
        </div>
      </header>
      <div className="settings">
        <nav className="settings__nav" aria-label="Settings sections">
          {sections.map(section => (
            <Link
              key={section.key}
              to={section.key === 'account' ? '/settings' : `/settings?section=${section.key}`}
              replace
              keepScroll
              aria-current={active === section.key ? 'page' : undefined}
            >
              <strong>{section.label}</strong>
              <span>{section.note}</span>
            </Link>
          ))}
        </nav>
        <div className="settings__body">
          {active === 'account' && <AccountSection />}
          {active === 'notifications' && <NotificationsSection />}
          {active === 'alerts' && <AlertsSection />}
          {active === 'team' && <TeamSection />}
          {active === 'policy' && <PolicySection params={params} />}
          {active === 'safety' && <SafetySection />}
        </div>
      </div>
    </div>
  );
}
