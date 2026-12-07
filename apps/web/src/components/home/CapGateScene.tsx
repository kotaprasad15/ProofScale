import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import type { CapGateController } from './capGateRenderer';

interface CapGateSceneProps {
  windowRef: RefObject<HTMLDivElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
}

export function CapGateFallback() {
  return <svg className="cap-gate-fallback" viewBox="0 0 640 320" aria-hidden="true">
    <defs><pattern id="cap-gate-dots" width="14" height="12" patternUnits="userSpaceOnUse"><rect width="2" height="2" fill="currentColor" /></pattern></defs>
    <path d="M24 136L580 116V200L24 220Z" fill="url(#cap-gate-dots)" opacity=".65" />
    <g fill="none" stroke="var(--accent)" strokeWidth="2"><ellipse cx="320" cy="168" rx="48" ry="90"/><ellipse cx="320" cy="168" rx="56" ry="100" strokeDasharray="1 9"/><path d="M536 122L576 102L612 128V184L574 208L536 182ZM536 122L574 148L612 128M574 148V208"/></g>
  </svg>;
}

export function CapGateScene({ windowRef, panelRef }: CapGateSceneProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<(HTMLDivElement | null)[]>([]);
  const score = useRef<HTMLSpanElement>(null);
  const readiness = useRef<HTMLSpanElement>(null);
  const explanation = useRef<HTMLParagraphElement>(null);
  const phase = useRef<HTMLSpanElement>(null);
  const load = useRef<HTMLDivElement>(null);
  const controller = useRef<CapGateController | null>(null);
  const pausedRef = useRef(false);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');

  useEffect(() => setHost(panelRef.current), [panelRef]);
  useEffect(() => {
    if (!host) return;
    let cancelled = false;
    // Keep Three.js outside the initial page bundle and the dashboard.
    void import('./capGateRenderer').then(({ createCapGateRenderer }) => {
      if (cancelled || !canvas.current || !windowRef.current) return;
      try {
        controller.current = createCapGateRenderer({
          canvas: canvas.current, slot: windowRef.current, labels: labels.current as HTMLElement[],
          score: score.current!, readiness: readiness.current!, explanation: explanation.current!, phase: phase.current!, load: load.current!,
        });
        controller.current.setPaused(pausedRef.current);
      } catch { setUnavailable(true); }
    }).catch(() => { if (!cancelled) setUnavailable(true); });
    return () => { cancelled = true; controller.current?.dispose(); controller.current = null; };
  }, [host, windowRef]);
  useEffect(() => { pausedRef.current = paused; controller.current?.setPaused(paused); }, [paused]);

  return <>
    <div className="cap-gate-layer" aria-hidden="true">
      <canvas ref={canvas} className="cap-gate-canvas" data-rendered="false" />
      <div className="cap-gate-huds">
        {['requests', 'p95', 'errors', 'error cap'].map((label, i) => <div className="cap-gate-hud mono" key={label} ref={el => { labels.current[i] = el; }}>{label} <b>{['300/s', '80 ms', '0.2%', '5%'][i]}</b></div>)}
      </div>
    </div>
    {host && createPortal(<div className="cap-gate-panel">
      <div className="cap-gate-panel-top"><span className="mono">THE CAP GATE / ILLUSTRATION</span><button type="button" className="cap-gate-playback" disabled={reduced || unavailable} aria-label={reduced || unavailable ? 'Static frame: Cap Gate illustration' : paused ? 'Play Cap Gate animation' : 'Pause Cap Gate animation'} onClick={() => setPaused(value => !value)}>{reduced || unavailable ? 'Static frame' : paused ? <><Play size={12}/> Play</> : <><Pause size={12}/> Pause</>}</button></div>
      <div className="cap-gate-result" aria-hidden="true"><span ref={score} className="cap-gate-score mono">98</span><div><span ref={readiness} className="cap-gate-readiness">Ready</span><span ref={phase} className="mono cap-gate-phase">LIGHT LOAD</span></div><span className="mono cap-gate-denominator">/ 100</span></div>
      <div className="cap-gate-load-track" aria-hidden="true"><div ref={load}/></div>
      <p ref={explanation} className="cap-gate-explanation" aria-hidden="true">Light load. Requests pass through the gate.</p>
      <p className="cap-gate-disclaimer">Illustrative values · 18-second loop · no traffic sent</p>
      <span className="sr-only">Illustration of requests passing through a bounded load gate. At an error rate above five percent, the illustrative readiness score is capped at forty-nine. This animation does not run a test.</span>
    </div>, host)}
  </>;
}
