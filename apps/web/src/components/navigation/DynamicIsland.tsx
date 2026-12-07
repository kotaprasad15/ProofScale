import { AnimatePresence,motion,useReducedMotion } from 'framer-motion';
import { ArrowUpRight,ChevronDown,X } from 'lucide-react';
import { useEffect,useRef,useState } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import type { InAppToast } from '../../hooks/useNotifications';
import { ThemeToggle } from '../../motion/ThemeToggle';
import { BrandLogo } from '../BrandLogo';
import { Button3D } from '../ui/Button3D';
import { WaveDots } from '../ui/WaveDots';
import type { IslandRun } from './RunStatusContext';

interface IslandProps {
  section?: string; dashboard?: boolean; onHome?: () => void;
  links: { label: string; href?: string; action?: () => void }[];
  actionLabel?: string; onAction?: () => void; run?: IslandRun | null;
  onReport?: (id: string) => void; toast?: InAppToast; onDismissToast?: (id: string) => void; onNavigate?: (path: string) => void;
}
export function DynamicIsland({ section = 'Overview', dashboard = false, onHome, links, actionLabel = 'Run a check', onAction, run, onReport, toast, onDismissToast, onNavigate }: IslandProps) {
  const [expanded, setExpanded] = useState(false);
  const [current, setCurrent] = useState(section);
  const [completed, setCompleted] = useState<IslandRun | null>(null);
  const desktop = useMediaQuery('(min-width: 1000px) and (hover: hover) and (pointer: fine)');
  const reduced = useReducedMotion();
  const root = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const restoringFocus = useRef(false);
  const previous = useRef<IslandRun | null>(null);
  const active = run && ['queued','starting','running','cancelling'].includes(run.status);
  useEffect(() => setCurrent(section), [section]);
  useEffect(() => {
    if (dashboard) return;
    const visible = new Set<HTMLElement>();
    const updateSection = () => {
      const activeSection = Array.from(visible).reverse().find(el => el.getAttribute('aria-hidden') !== 'true');
      if (activeSection) setCurrent(activeSection.dataset.section || section);
    };
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => { if (entry.isIntersecting) visible.add(entry.target as HTMLElement); else visible.delete(entry.target as HTMLElement); });
      updateSection();
    }, { rootMargin: '-12% 0px -60% 0px', threshold: .05 });
    const mutations = new MutationObserver(updateSection);
    document.querySelectorAll('[data-section]').forEach(el => { observer.observe(el); mutations.observe(el, { attributes: true, attributeFilter: ['aria-hidden'] }); });
    return () => { observer.disconnect(); mutations.disconnect(); };
  }, [dashboard, section]);
  useEffect(() => {
    let last = window.scrollY;
    const scroll = () => {
      const now = window.scrollY;
      if (Math.abs(now - last) < 12) return;
      if (!root.current?.querySelector(':focus-visible')) setExpanded(now < last && now > 64);
      last = now;
    };
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setExpanded(false); };
    window.addEventListener('scroll', scroll, { passive: true });
    document.addEventListener('pointerdown', outside);
    return () => { window.removeEventListener('scroll', scroll); document.removeEventListener('pointerdown', outside); };
  }, []);
  useEffect(() => {
    if (run?.status === 'completed' && previous.current?.id === run.id && previous.current.status !== 'completed') { setCompleted(run); setExpanded(true); }
    if (run?.status === 'completed') setCompleted(current => current?.id === run.id ? run : current);
    if (active) setCompleted(null);
    previous.current = run ?? null;
  }, [run, active]);
  useEffect(() => { if (toast) setExpanded(true); }, [toast?.id]);
  const close = () => setExpanded(false);
  return <header ref={root} className={`island-anchor ${dashboard ? 'island-dashboard' : ''}`} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }} onKeyDown={e => { if (e.key === 'Escape') { close(); restoringFocus.current = true; toggle.current?.focus(); restoringFocus.current = false; } }}>
    <motion.div layout transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 330, damping: 32 }} className={`island ${expanded ? 'island-expanded' : ''} ${active ? 'island-live' : ''}`}
      onMouseEnter={() => { if (desktop) setExpanded(true); }} onMouseLeave={() => { if (desktop && !root.current?.querySelector(':focus-visible')) close(); }}>
      <div className="island-top">
        <BrandLogo onClick={onHome} />
        <span className="island-divider" />
        <button ref={toggle} type="button" className="island-trigger" aria-expanded={expanded} aria-controls="island-navigation" onClick={event => { if (desktop && event.detail > 0) setExpanded(true); else setExpanded(v => !v); }} onFocus={event => { if (desktop && !restoringFocus.current && event.currentTarget.matches(':focus-visible')) setExpanded(true); }}>
          {active ? <><WaveDots /><span className="mono">{run.status === 'running' ? 'Running' : run.status} {run.percent != null && `· ${run.percent}%`}</span></> : <><span className="status-dot" /><span>{completed ? 'Report ready' : current}</span></>}
          <ChevronDown size={13} style={{ transform: expanded ? 'rotate(180deg)' : undefined }} />
        </button>
        <ThemeToggle compact />
      </div>
      <div className="island-panels">
      <AnimatePresence initial={false}>
        {expanded && <motion.nav key="links" id="island-navigation" className="island-links" aria-label={dashboard ? 'Workspace navigation' : 'Main navigation'} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: reduced ? 0 : .15 }}>
          {links.map(link => link.href ? <a key={link.label} href={link.href} onClick={close}>{link.label}</a> : <button key={link.label} onClick={() => { close(); link.action?.(); }}>{link.label}</button>)}
          {onAction && <Button3D onClick={() => { close(); onAction(); }}>{actionLabel}<ArrowUpRight size={14} /></Button3D>}
        </motion.nav>}
      </AnimatePresence>
      {(toast || completed) && <div className="island-notice" role="status">
        <div><strong>{toast?.title || 'Readiness check complete'}</strong><p>{toast?.body || (completed?.score != null ? `${completed.score}/100 · Readiness score` : 'Your measured results are ready.')}</p></div>
        {toast?.linkUrl ? <button onClick={() => { onNavigate?.(toast.linkUrl!); onDismissToast?.(toast.id); }}>View details <ArrowUpRight size={12} /></button> : completed && <Button3D variant="ghost" onClick={() => { onReport?.(completed.id); setCompleted(null); }}>View report</Button3D>}
        <button aria-label="Dismiss notification" className="icon-button" onClick={() => { if(toast) onDismissToast?.(toast.id); setCompleted(null); }}><X size={14} /></button>
      </div>}
      </div>
    </motion.div>
  </header>;
}
