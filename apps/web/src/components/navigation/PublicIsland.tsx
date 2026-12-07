import { DynamicIsland } from './DynamicIsland';
export interface PublicNavProps {
  onSignIn: () => void; onSignUp: () => void; isLoggedIn?: boolean;
  onGoToDashboard?: () => void; onLogout?: () => void; userEmail?: string; onGoHome?: () => void;
}
export function PublicIsland(props: PublicNavProps) {
  const page = location.pathname === '/docs' ? 'Documentation' : location.pathname === '/faq' ? 'FAQ' : 'Overview';
  const home = location.pathname === '/' || location.pathname === '/home';
  return <DynamicIsland section={page} onHome={props.onGoHome} onAction={props.isLoggedIn ? props.onGoToDashboard : props.onSignUp} actionLabel={props.isLoggedIn ? 'Dashboard' : 'Run a check'} links={[
    { label: 'Product', href: home ? '#product' : '/#product' },
    { label: 'How it works', href: home ? '#how-it-works' : '/#how-it-works' },
    { label: 'Safety', href: home ? '#safety' : '/#safety' },
    { label: 'Docs', href: '/docs' },
    { label: props.isLoggedIn ? 'Log out' : 'Login', action: props.isLoggedIn ? props.onLogout : props.onSignIn },
  ]} />;
}
