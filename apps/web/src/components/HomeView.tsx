import { useRef } from 'react';
import { useHomeScroll } from '../hooks/useHomeScroll';
import { DitherBackground } from './background/DitherBackground';
import { AuthorizeMeasure } from './home/AuthorizeMeasure';
import { ClosingCTA } from './home/ClosingCTA';
import { HeroSection } from './home/HeroSection';
import './home/home.css';
import { MinimalFooter } from './home/MinimalFooter';
import { ProveSection } from './home/ProveSection';
import { ScoreSection } from './home/ScoreSection';
import { PublicIsland,type PublicNavProps } from './navigation/PublicIsland';
export const HomeNavbar = PublicIsland;
export function HomeView(props: PublicNavProps) {
  const root = useRef<HTMLElement>(null);
  useHomeScroll(root);
  const start = props.isLoggedIn && props.onGoToDashboard ? props.onGoToDashboard : props.onSignUp;
  return <div className="home-shell"><DitherBackground page/><a href="#main-content" className="skip-link">Skip to content</a><PublicIsland {...props}/><main id="main-content" ref={root} className="homepage"><HeroSection onStart={start}/><AuthorizeMeasure/><ScoreSection/><ProveSection/><ClosingCTA onStart={start}/></main><MinimalFooter onSignIn={props.onSignIn}/></div>;
}
