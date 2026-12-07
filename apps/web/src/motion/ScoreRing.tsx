import { ScoreGauge } from '../components/dashboard/ScoreGauge';
import { readinessTone } from '../components/ui/StatusChip';
export const scoreTone = (score:number) => readinessTone(score).tone;
export function ScoreRing({score,size=148,label='Readiness'}:{score:number;size?:number;strokeWidth?:number;label?:string;showGlow?:boolean}) { return <div aria-label={label}><ScoreGauge score={score} size={size}/></div>; }
