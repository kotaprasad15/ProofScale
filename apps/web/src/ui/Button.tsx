import { forwardRef, useEffect, useRef, useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet-danger';
type Size = 'sm' | 'md' | 'lg';

function classes(variant: Variant, size: Size, block?: boolean, extra = '') {
  return ['btn', variant !== 'secondary' && `btn--${variant}`, size !== 'md' && `btn--${size}`, block && 'btn--block', extra]
    .filter(Boolean)
    .join(' ');
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; block?: boolean };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', block, className, type = 'button', ...props },
  ref,
) {
  return <button ref={ref} type={type} className={classes(variant, size, block, className)} {...props} />;
});

export type LinkButtonProps = AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; size?: Size; block?: boolean };

export function LinkButton({ variant = 'secondary', size = 'md', block, className, ...props }: LinkButtonProps) {
  return <a className={classes(variant, size, block, className)} {...props} />;
}

export function IconButton({
  label,
  outlined,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; outlined?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`icon-btn${outlined ? ' icon-btn--outlined' : ''} ${className}`}
      {...props}
    />
  );
}

/**
 * Press and hold for 1.2 seconds to confirm. Keyboard users get a second,
 * explicit confirmation button instead of having to hold a key.
 */
export function HoldButton({
  label,
  onConfirm,
  disabled,
  confirmLabel = 'Confirm',
}: {
  label: string;
  onConfirm: () => void | Promise<void>;
  disabled?: boolean;
  confirmLabel?: string;
}) {
  const [holding, setHolding] = useState(false);
  const [explicit, setExplicit] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };

  const start = () => {
    if (disabled || timer.current) return;
    setHolding(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setHolding(false);
      void onConfirm();
    }, 1200);
  };

  useEffect(() => {
    const onHide = () => {
      if (document.hidden) cancel();
    };
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);

  useEffect(() => {
    if (disabled) cancel();
  }, [disabled]);

  return (
    <span className="hold">
      <button
        type="button"
        className={`btn btn--danger hold__button${holding ? ' is-holding' : ''}`}
        disabled={disabled}
        aria-label={`${label}. Press and hold, or press Enter to confirm in a second step.`}
        onPointerDown={event => {
          if (event.button === 0) start();
        }}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setExplicit(true);
          }
          if (event.key === 'Escape') setExplicit(false);
        }}
        onClick={event => {
          if (event.detail === 0) setExplicit(true);
        }}
      >
        <span>{holding ? 'Keep holding…' : label}</span>
        <span className="hold__fill" aria-hidden="true" />
      </button>
      {explicit && (
        <span className="hold__confirm" role="group" aria-label="Confirm">
          <Button
            variant="danger"
            size="sm"
            autoFocus
            onClick={() => {
              setExplicit(false);
              void onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setExplicit(false)}>
            Keep running
          </Button>
        </span>
      )}
    </span>
  );
}
