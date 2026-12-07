import { Check,CornerDownRight,LockKeyhole,Power,ShieldCheck } from 'lucide-react';
export function AuthorizeMeasure() {
  return <section id="how-it-works" className="story-pin">
    <div className="container-shell story-viewport"><div className="story-track">
      <article id="safety" data-section="Authorize" className="story-pane">
        <div className="story-copy"><span className="eyebrow">01 / Before the first request</span><div className="story-heading-window"><h2>Authorize<span>.</span></h2></div><div className="story-details"><p>Your target.<br />Your permission.<br /><span>Your boundaries.</span></p><div className="story-description">Good evidence starts with a safe test. Register an endpoint you are authorized to test, then define exactly where the traffic can go.</div><span className="story-scroll mono"><CornerDownRight size={15} /> SCROLL TO APPLY PRESSURE</span></div></div>
        <div className="panel authorization-card story-card">
          <div className="panel-title"><span className="mono">PRE-FLIGHT / SAFETY GATES</span><ShieldCheck size={17}/></div>
          <div className="target-preview"><span className="mono">AUTHORIZED TARGET</span><strong>https://your-app.com</strong><small>Example target · authorization required</small></div>
          {[{icon:Check,title:'Explicit authorization',copy:'Acknowledge your right to test this target.'},{icon:LockKeyhole,title:'SSRF & private-IP guard',copy:'Private networks and restricted addresses stay out of scope.'},{icon:Power,title:'Emergency kill switch',copy:'An operator can halt active and queued execution.'}].map(({icon:Icon,title,copy},i)=><div className="safety-gate" key={title}><div className="gate-icon"><Icon size={18}/></div><div><h3>{title}</h3><p>{copy}</p></div><span className="mono gate-index">0{i+1}</span></div>)}
          <div className="card-footnote mono">NO AUTHORIZATION → NO LOAD</div>
        </div>
      </article>
      <article data-section="Measure" className="story-pane">
        <div className="story-copy"><span className="eyebrow">02 / Pressure, with a ceiling</span><div className="story-heading-window"><h2>Measure<span>.</span></h2></div><div className="story-details"><p>Ramp the load.<br />Watch the signal.<br /><span>Find the limit.</span></p><div className="story-description">Set concurrency, duration and request-rate limits. Observe latency and errors inside a bounded, repeatable test envelope.</div></div></div>
        <div className="panel measure-card story-card"><div className="panel-title"><span className="mono">CONTROLLED LOAD ENVELOPE</span><span className="neutral-chip">ILLUSTRATION</span></div>
          <div className="measure-readouts"><div><span>p95 LATENCY</span><strong>Observe<span> / ms</span></strong></div><div><span>REQUEST RATE</span><strong>Bounded<span> / req·s⁻¹</span></strong></div></div>
          <div className="example-plot">
            <div className="chart-grid" />
            <svg viewBox="0 0 440 200" role="img" aria-label="Illustrative stepped request ramp and p95 latency line"><path d="M0 180H70V145H140V110H210V75H280V40H350V110H400V180H440V200H0Z" fill="var(--accent)" opacity=".10"/><path d="M0 180H70V145H140V110H210V75H280V40H350V110H400V180H440" fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="4 5"/><path d="M0 146L25 143L50 147L80 131L105 136L130 124L155 128L185 109L210 114L240 90L265 96L290 79L315 83L345 61L370 97L395 119L420 128L440 132" fill="none" stroke="var(--accent)" strokeWidth="2.5"/></svg>
            <div className="plot-cover" />
          </div><div className="plot-axis mono"><span>0s / WARM</span><span>RAMP → HOLD → COOL</span><span>END</span></div><div className="plot-legend"><span><i/>p95 latency</span><span><i/>requests / sec</span></div>
          <div className="card-footnote">The envelope is declared before execution. Limits stay enforced throughout.</div>
        </div>
      </article>
    </div></div>
  </section>;
}
