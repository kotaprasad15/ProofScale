import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

interface FieldShell {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  className?: string;
}

function describedBy(id: string, hint?: ReactNode, error?: string | null) {
  return [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
}

function Shell({ id, label, hint, error, optional, className, children }: FieldShell & { id: string; children: ReactNode }) {
  return (
    <div className={`field ${className ?? ''}`}>
      <label className="field__label" htmlFor={id}>
        {label}
        {optional && <span className="field__optional"> (optional)</span>}
      </label>
      {children}
      {hint && (
        <p className="field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field__error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({
  label,
  hint,
  error,
  optional,
  className,
  mono,
  addon,
  id: givenId,
  ...props
}: FieldShell & InputHTMLAttributes<HTMLInputElement> & { mono?: boolean; addon?: ReactNode }) {
  const generated = useId();
  const id = givenId ?? generated;
  const input = (
    <input
      id={id}
      className={`input${mono ? ' input--mono' : ''}`}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, hint, error)}
      {...props}
    />
  );
  return (
    <Shell id={id} label={label} hint={hint} error={error} optional={optional} className={className}>
      {addon ? (
        <div className="input-group">
          <span className="input-group__addon">{addon}</span>
          {input}
        </div>
      ) : (
        input
      )}
    </Shell>
  );
}

export function TextAreaField({
  label,
  hint,
  error,
  optional,
  className,
  mono,
  id: givenId,
  ...props
}: FieldShell & TextareaHTMLAttributes<HTMLTextAreaElement> & { mono?: boolean }) {
  const generated = useId();
  const id = givenId ?? generated;
  return (
    <Shell id={id} label={label} hint={hint} error={error} optional={optional} className={className}>
      <textarea
        id={id}
        className={`textarea${mono ? ' textarea--mono' : ''}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...props}
      />
    </Shell>
  );
}

export function SelectField({
  label,
  hint,
  error,
  optional,
  className,
  children,
  id: givenId,
  ...props
}: FieldShell & SelectHTMLAttributes<HTMLSelectElement>) {
  const generated = useId();
  const id = givenId ?? generated;
  return (
    <Shell id={id} label={label} hint={hint} error={error} optional={optional} className={className}>
      <select id={id} className="select" aria-describedby={describedBy(id, hint, error)} {...props}>
        {children}
      </select>
    </Shell>
  );
}

export function Checkbox({
  label,
  description,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; description?: ReactNode }) {
  return (
    <label className={`check ${className}`}>
      <input type="checkbox" {...props} />
      <span className="check__body">
        <span>{label}</span>
        {description && <small>{description}</small>}
      </span>
    </label>
  );
}

export function Switch({
  label,
  description,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; description?: ReactNode }) {
  return (
    <label className={`switch ${className}`}>
      <span className="check__body">
        <span>{label}</span>
        {description && <small>{description}</small>}
      </span>
      <input type="checkbox" role="switch" {...props} />
    </label>
  );
}

export function Choice({
  name,
  value,
  checked,
  onChange,
  title,
  description,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  title: ReactNode;
  description?: ReactNode;
}) {
  return (
    <label className="choice">
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)} />
      <strong>{title}</strong>
      {description && <span>{description}</span>}
    </label>
  );
}
