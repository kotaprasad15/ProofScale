import { ArrowDown,ArrowUpRight,ShieldCheck } from 'lucide-react';
import { useRef } from 'react';
import { Button3D } from '../ui/Button3D';
import { CapGateFallback, CapGateScene } from './CapGateScene';
export function HeroSection({ onStart }: { onStart: () => void }) {
  const windowRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  return <section id="product" data-section="Overview" className="home-hero">
    <CapGateScene windowRef={windowRef} panelRef={panelRef}/>
    <div className="container-shell hero-content">
      <div className="hero-topline"><span className="eyebrow">Application readiness, measured.</span></div>
      <div className="hero-grid">
        <div className="hero-copy">
          <h1>Know if your app is ready, <span className="hero-secondary">before your users find out.</span></h1>
          <p>Run bounded load tests against targets you’ve authorized. Turn real application behavior into a readiness score you can stand behind.</p>
          <div className="hero-actions"><Button3D onClick={onStart}>Run a readiness check <ArrowUpRight size={17} /></Button3D><a className="button-3d button-3d--ghost" href="#how-it-works">See how it works <ArrowDown size={15} /></a></div>
          <div className="hero-note"><ShieldCheck size={14} /><span>Authorized targets. Defined limits. Your control.</span></div>
        </div>
        <div className="hero-scene-slot">
          <div ref={windowRef} className="cap-gate-window"><CapGateFallback/></div>
          <div ref={panelRef} className="cap-gate-panel-host"/>
        </div>
      </div>
      <div className="hero-footer"><span className="mono">A CLEAR PATH TO RELEASE CONFIDENCE</span><div className="hero-steps">{['Authorize','Measure','Score','Prove'].map((step,i)=><a href={i < 2 ? '#how-it-works' : i === 2 ? '#score' : '#prove'} key={step}><span>0{i+1}</span>{step}<ArrowUpRight size={12}/></a>)}</div></div>
    </div>
  </section>;
}
