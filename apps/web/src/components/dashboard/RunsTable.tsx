import { ArrowUpRight,FileText } from 'lucide-react';
import { useEffect,useState } from 'react';
import { Button3D } from '../ui/Button3D';
import { StatusChip,readinessTone } from '../ui/StatusChip';
import { shareStatus,useTrackedShares } from './shareState';
interface RunRow { id:string; planName:string; status:string; score:number|null; createdAt:Date|string; targetBaseUrl:string; }
export function RunsTable({ runs, onSelect, onCreate }: { runs:RunRow[]; onSelect:(id:string)=>void; onCreate?:()=>void }) {
  const [filter,setFilter] = useState('All runs');
  const [shareFilter,setShareFilter] = useState('All links');
  const [now,setNow] = useState(Date.now);
  const shares = useTrackedShares();
  useEffect(()=>{ const timer=setInterval(()=>setNow(Date.now()),60000); return ()=>clearInterval(timer); },[]);
  const filtered = runs.filter(r=>(filter==='All runs'||r.status===filter.toLowerCase())&&(shareFilter==='All links'||shareStatus(shares,r.id,now)===shareFilter));
  return <section className="panel runs-panel"><div className="panel-title"><h2><FileText size={15}/> Runs & reports <span className="neutral-chip">{runs.length}</span></h2><div className="table-filters"><label className="sr-only" htmlFor="run-filter">Filter runs</label><select id="run-filter" value={filter} onChange={e=>setFilter(e.target.value)}>{['All runs','Completed','Running','Queued','Failed','Cancelled'].map(v=><option key={v}>{v}</option>)}</select><label className="sr-only" htmlFor="share-filter">Filter share links</label><select id="share-filter" value={shareFilter} onChange={e=>setShareFilter(e.target.value)}>{['All links','Active','Expiring','Expired','Revoked','Not tracked'].map(v=><option key={v}>{v}</option>)}</select></div></div>
    {filtered.length ? <div className="table-scroll"><table className="mission-table"><thead><tr><th>Run / target</th><th>Created</th><th>Status</th><th>Readiness</th><th>Share link</th><th><span className="sr-only">Report</span></th></tr></thead><tbody>{filtered.slice(0,50).map(run=><tr key={run.id}><td><strong>{run.planName}</strong><span>{run.targetBaseUrl}</span></td><td className="mono">{new Date(run.createdAt).toLocaleDateString(undefined,{month:'short',day:'numeric'})}<span>{new Date(run.createdAt).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})}</span></td><td><span className="neutral-chip">{run.status}</span></td><td>{run.score == null ? <span className="mono">—</span> : <div className="table-score"><strong className="mono">{run.score}</strong><StatusChip {...readinessTone(run.score)}/></div>}</td><td><span className="neutral-chip">{shareStatus(shares,run.id,now)}</span></td><td><button className="icon-button" onClick={()=>onSelect(run.id)} aria-label={`View report for ${run.planName}`}><ArrowUpRight size={16}/></button></td></tr>)}</tbody></table></div> : <div className="panel-empty"><FileText size={24}/><h3>{runs.length ? 'No matching runs' : 'Your evidence starts with a run.'}</h3><p>{runs.length ? 'Try a different run or link filter.' : 'Run a bounded check to create your first readiness report.'}</p>{!runs.length && onCreate && <Button3D onClick={onCreate}>Create a test plan <ArrowUpRight size={14}/></Button3D>}{!!runs.length && <button className="text-action" onClick={()=>{setFilter('All runs');setShareFilter('All links');}}>Clear filters</button>}</div>}
    <div className="card-footnote">Share status tracks links created in this browser session. Open a report to create or revoke a link.{filtered.length>50 && ' Showing the latest 50 matches.'}</div>
  </section>;
}
