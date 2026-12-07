import { forwardRef,useEffect,useRef,useState,type ButtonHTMLAttributes } from 'react';

type Button3DProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' };
export const Button3D = forwardRef<HTMLButtonElement, Button3DProps>(function Button3D({ variant = 'primary', className = '', type = 'button', children, ...props }, ref) {
  return <button ref={ref} type={type} className={`button-3d button-3d--${variant} ${className}`} {...props}>{children}</button>;
});

export function HoldToConfirmButton({ onConfirm, disabled, label = 'Hold to stop', ...props }: { onConfirm: () => void | Promise<void>; disabled?: boolean; label?: string }) {
  const [holding, setHolding] = useState(false);
  const [accessibleConfirm, setAccessibleConfirm] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; setHolding(false); };
  const start = () => {
    if (disabled || timer.current) return;
    setHolding(true);
    timer.current = setTimeout(() => { timer.current = null; setHolding(false); setAccessibleConfirm(false); void onConfirm(); }, 1200);
  };
  useEffect(() => {
    const onHide = () => { if (document.hidden) cancel(); };
    window.addEventListener('blur', cancel); document.addEventListener('visibilitychange', onHide);
    return () => { if (timer.current) clearTimeout(timer.current); window.removeEventListener('blur', cancel); document.removeEventListener('visibilitychange', onHide); };
  }, []);
  useEffect(() => { if (disabled) cancel(); }, [disabled]);
  return <div className="hold-control">
    <Button3D variant="danger" disabled={disabled} aria-label={`${label}. Hold for 1.2 seconds. Release to cancel.`}
      onPointerDown={e => { if (e.button === 0) start(); }} onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel} onBlur={cancel}
      onKeyDown={e => { if (e.key === 'Escape') { cancel(); setAccessibleConfirm(false); } if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start(); } }}
      onKeyUp={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); cancel(); } }}
      onClick={e => { if (e.detail === 0) setAccessibleConfirm(true); }}>
      <span>{holding ? 'Keep holding…' : label}</span><span className={`hold-progress ${holding ? 'holding' : ''}`} aria-hidden="true" />
    </Button3D>
    {accessibleConfirm && <div className="hold-confirm" role="group" aria-label="Confirm emergency action"><span>Stop execution?</span><Button3D variant="danger" disabled={disabled} onClick={() => { setAccessibleConfirm(false); void onConfirm(); }}>Confirm stop</Button3D><button onClick={() => setAccessibleConfirm(false)}>Cancel</button></div>}
  </div>;
}
