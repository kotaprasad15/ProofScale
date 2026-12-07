import type { ScoreBreakdown } from '@proofscale/shared';
import { SCORE_CATEGORIES } from '../home/ScoreSection';
export function CategoryBreakdown({ categories }: { categories?: ScoreBreakdown['categories'] }) {
  return <section className="panel category-panel"><div className="panel-title"><h2>Category breakdown</h2><span className="mono">WEIGHT / CONTRIBUTION</span></div><div className="category-list">
    {SCORE_CATEGORIES.map(({key,name,weight}) => { const category = categories?.[key]; return <div key={key} className="category-row"><div><span>{name}</span><span className="mono"><small>{weight}%</small> {category?.weightedScore != null ? category.weightedScore.toFixed(1) : '—'}<small> / {weight}</small></span></div><div className="weight-track"><div className="dither-fill" style={{clipPath:`inset(0 ${100 - (category?.score ?? 0)}% 0 0)`}}/></div></div>; })}
    {!categories && <p className="panel-helper">Category contributions appear after a scored run.</p>}
  </div></section>;
}
