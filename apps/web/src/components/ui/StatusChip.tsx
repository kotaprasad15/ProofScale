export type ReadinessTone = 'ready' | 'cond' | 'needs' | 'notready';
const classes:Record<ReadinessTone,string>={ready:'status-pill-ready',cond:'status-pill-cond',needs:'status-pill-needs',notready:'status-pill-notready'};
const labels = new Set(['ready','conditionally ready','needs investigation','not ready']);
export function StatusChip({tone,label}:{tone:ReadinessTone;label:string}) {
  return <span className={`status-chip inline-flex items-center gap-1.5 font-mono text-[10px] ${labels.has(label.toLowerCase())?classes[tone]:'status-pill-neutral'}`}><span className="w-1 h-1 rounded-full bg-current shrink-0"/>{label}</span>;
}
export function readinessTone(score:number):{tone:ReadinessTone;label:string} {
  if(score>=90)return{tone:'ready',label:'Ready'};
  if(score>=75)return{tone:'cond',label:'Conditionally ready'};
  if(score>=50)return{tone:'needs',label:'Needs investigation'};
  return{tone:'notready',label:'Not ready'};
}
