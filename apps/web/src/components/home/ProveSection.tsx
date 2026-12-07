import { ArrowUpRight,FileText,Fingerprint,Link2,ShieldCheck } from 'lucide-react';
export function ProveSection() {
  return <section id="prove" data-section="Prove" className="prove-section container-shell">
    <div className="prove-copy" data-fade><span className="eyebrow">04 / Evidence that travels</span><h2>Don't just say<br />it's ready.<br /><span>Prove it.</span></h2><p>Bring the score, workload and findings into one report. Share the evidence with your team, with access that stays in your hands.</p><div className="prove-features"><span><Fingerprint size={16}/> Hashed share tokens</span><span><Link2 size={16}/> Expiring, revocable links</span><span><ShieldCheck size={16}/> Test envelope included</span></div><a href="/docs#docs-reports">Inside a readiness report <ArrowUpRight size={15}/></a></div>
    <div className="report-perspective"><article className="report-preview panel">
      <div className="panel-title"><span className="report-brand"><FileText size={16}/> RATECAP / REPORT</span><span className="neutral-chip">ILLUSTRATIVE</span></div>
      <div className="report-score"><div><span className="eyebrow">Application readiness</span><strong className="mono">92<span>/100</span></strong><span className="report-ready">Ready</span></div><svg className="report-stamp" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43" fill="none" stroke="var(--border-strong)" strokeDasharray="1 4" strokeWidth="5"/><path d="m34 50 11 11 23-26" fill="none" stroke="var(--accent)" strokeWidth="2"/></svg></div>
      <div className="report-metrics">{[['p95 latency','184 ms'],['Error rate','0.12%'],['Throughput','48.6 req/s']].map(([label,value])=><div key={label}><span>{label}</span><strong className="mono">{value}</strong></div>)}</div>
      <div className="report-envelope"><span className="mono">DECLARED ENVELOPE</span><p>Staging · 25 virtual users · 60 seconds</p><small>Example values to show report format.</small></div>
      <div className="share-chip"><Link2 size={15}/><span className="mono">/share/ps_share_••••8f2a</span><span className="neutral-chip">EXPIRES IN 7D</span></div>
      <div className="report-bottom mono"><span>HASHED TOKEN · REVOCABLE ACCESS</span><span>mvp-1</span></div>
    </article></div>
  </section>;
}
