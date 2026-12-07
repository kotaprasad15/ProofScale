import { useId } from 'react';
import { AnimatedNumber } from '../../motion/AnimatedNumber';
export function ScoreGauge({ score, size = 176 }: { score: number | null; size?: number }) {
  const pattern = useId().replaceAll(':','');
  const value = score == null ? 0 : Math.max(0,Math.min(100,score));
  return <div className="score-gauge" style={{width:size,height:size}} role="img" aria-label={score == null ? 'No readiness score yet' : `Readiness score ${score} out of 100`}>
    <svg viewBox="0 0 200 200" aria-hidden="true"><defs><pattern id={pattern} width="4" height="4" patternUnits="userSpaceOnUse"><rect width="1.6" height="1.6" fill="var(--accent)"/></pattern></defs><circle cx="100" cy="100" r="87" fill="none" stroke="var(--surface-raised)" strokeWidth="12"/><circle cx="100" cy="100" r="87" fill="none" stroke={`url(#${pattern})`} strokeWidth="12" pathLength="100" strokeDasharray={`${value} 100`} transform="rotate(-90 100 100)"/></svg>
    <div aria-hidden="true"><strong>{score == null ? '—' : <AnimatedNumber value={score}/>}</strong><span className="mono">OUT OF 100</span></div>
  </div>;
}
