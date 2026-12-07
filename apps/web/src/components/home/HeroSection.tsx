import { ArrowDown,ArrowUpRight,ShieldCheck } from 'lucide-react';
import { DitherBackground } from '../background/DitherBackground';
import { Button3D } from '../ui/Button3D';
export function HeroSection({ onStart }: { onStart: () => void }) {
  return <section id="product" data-section="Overview" className="home-hero">
    <DitherBackground />
    <div className="container-shell hero-content">
      <div className="hero-topline"><span className="eyebrow">Application readiness, measured.</span><span className="mono hero-edition">BOUNDED LOAD / DETERMINISTIC EVIDENCE</span></div>
      <div className="hero-grid">
        <div className="hero-copy">
          <h1>Know if your app<br className="desktop-break" /> is ready, <span className="hero-secondary">before<br className="desktop-break" /> your users find out.</span></h1>
          <p>Put your next release under controlled pressure. Turn real application behavior into a readiness score you can stand behind.</p>
          <div className="hero-actions"><Button3D onClick={onStart}>Run a readiness check <ArrowUpRight size={17} /></Button3D><a className="button-3d button-3d--ghost" href="#how-it-works">See how it works <ArrowDown size={15} /></a></div>
          <div className="hero-note"><ShieldCheck size={14} /><span>Authorized targets. Defined limits. Your control.</span></div>
        </div>
        <div className="hero-instrument" aria-hidden="true">
          <div className="instrument-corner corner-tl" /><div className="instrument-corner corner-tr" /><div className="instrument-corner corner-bl" /><div className="instrument-corner corner-br" />
          <span className="instrument-coordinate mono">SYS.01 / OBSERVATION FIELD</span>
          <div className="instrument-cross"><span /><span /></div>
          <div className="instrument-caption"><span className="mono">LESS GUESSWORK.</span><strong>More certainty.</strong><span className="mono">SIGNAL → SCORE → EVIDENCE</span></div>
        </div>
      </div>
      <div className="hero-footer"><span className="mono">A CLEAR PATH TO RELEASE CONFIDENCE</span><div className="hero-steps">{['Authorize','Measure','Score','Prove'].map((step,i)=><a href={i < 2 ? '#how-it-works' : i === 2 ? '#score' : '#prove'} key={step}><span>0{i+1}</span>{step}<ArrowUpRight size={12}/></a>)}</div></div>
    </div>
  </section>;
}
