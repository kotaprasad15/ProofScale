import { ArrowUpRight } from 'lucide-react';
export const SCORE_CATEGORIES = [
  { key: 'reliability', name: 'Reliability', weight: 30, detail: 'Do requests succeed?' },
  { key: 'latency', name: 'Latency', weight: 25, detail: 'Do responses meet the budget?' },
  { key: 'capacityBehavior', name: 'Capacity Behavior', weight: 20, detail: 'How does the app respond to load?' },
  { key: 'stability', name: 'Stability', weight: 15, detail: 'Does performance stay consistent?' },
  { key: 'readinessHygiene', name: 'Readiness Hygiene', weight: 10, detail: 'Are the readiness checks in place?' },
] as const;
export function ScoreSection() {
  return <section id="score" data-section="Score" className="score-section container-shell">
    <div className="section-heading" data-fade><div><span className="eyebrow">03 / A score you can explain</span><h2>Five signals.<br /><span>One clear answer.</span></h2></div><div><p>No black box. Every category has a fixed weight. The same measured inputs produce the same readiness score.</p><a href="/docs#docs-metrics">Explore the methodology <ArrowUpRight size={14}/></a></div></div>
    <div className="score-layout">
      <div className="weight-list">{SCORE_CATEGORIES.map(({key,name,weight,detail},i)=><div className="weight-row" key={key}><span className="mono weight-index">0{i+1}</span><div className="weight-body"><div><h3>{name}</h3><span className="mono"><span data-count={weight} aria-hidden="true">{weight}</span><span className="sr-only">{weight}</span> <small>/ 100</small></span></div><div className="weight-track"><div className="dither-fill" /><div className="dither-cover" data-score-fill={weight / 30} style={{ transform: `translateX(${weight / 30 * 100}%)` }}/></div><p>{detail}</p></div></div>)}</div>
      <aside className="score-rules panel"><span className="eyebrow">Interpret the result</span><div className="readiness-legend">{[['90—100','Ready','ok'],['75—89','Conditionally ready','warn'],['50—74','Needs investigation','investigate'],['00—49','Not ready','bad']].map(([range,label,color])=><div key={range}><span className="mono">{range}</span><strong style={{color:`var(--${color})`}}>{label}</strong></div>)}</div><div className="hard-cap"><div className="hard-cap-scale"><span className="cap-marker" /></div><span className="mono">HARD CAP / 49</span><h3>A high average can't hide a critical failure.</h3><p>An error rate above 5% caps the score at 49. The result is <span style={{color:'var(--bad)'}}>Not ready</span>.</p></div><div className="card-footnote">Readiness is conditional on the declared test envelope.</div></aside>
    </div>
  </section>;
}
