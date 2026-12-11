import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { SessionUser } from '../App';
import type { DemoRole } from '../demo/session';
import { errorMessage, fmtSeconds } from '../lib/format';
import { LIMITS } from '../lib/readiness';
import { Link, useRouter } from '../lib/router';
import { BrandLogo } from '../ui/Brand';
import { Button, LinkButton } from '../ui/Button';
import { Notice } from '../ui/Feedback';
import { TextField } from '../ui/Field';
import { saveSessionCredentials } from '../utils/session';
import { trpc } from '../utils/trpc';
import './site.css';

type Mode = 'signin' | 'signup' | 'forgot' | 'reset';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const API_BASE = import.meta.env.VITE_API_URL?.replace(/\/$/, '') || '';

const GOOGLE_ERRORS: Record<string, string> = {
  unavailable: 'Google sign-in is not set up yet. Use your email and password.',
  cancelled: 'Google sign-in was cancelled.',
  expired: 'That Google sign-in took too long. Try again.',
  email_not_verified: 'Google has not verified that email address, so it cannot be used to sign in.',
  account_unavailable: 'That account cannot sign in with Google.',
  failed: 'Google sign-in did not work. Try again, or use your email and password.',
};

function GoogleMark() {
  return (
    <svg className="auth__google-mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  hint,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  hint?: string;
  error?: string | null;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-field">
      <TextField
        label={label}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        value={value}
        hint={hint}
        error={error}
        onChange={event => onChange(event.target.value)}
      />
      <button type="button" className="password-field__toggle" aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} aria-pressed={visible} onClick={() => setVisible(!visible)}>
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}

export function AuthPage({
  mode: routeMode,
  onLogin,
  onDemoLogin,
}: {
  mode: 'signin' | 'signup';
  onLogin: (user: SessionUser) => void;
  onDemoLogin: (role: DemoRole) => Promise<void>;
}) {
  const { navigate } = useRouter();
  const [mode, setMode] = useState<Mode>(routeMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [name, setName] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [demoBusy, setDemoBusy] = useState<DemoRole | null>(null);
  const [checkedEmail, setCheckedEmail] = useState('');

  const login = trpc.auth.login.useMutation();
  const signup = trpc.auth.signup.useMutation();
  const requestReset = trpc.auth.requestPasswordReset.useMutation();
  const completeReset = trpc.auth.completePasswordReset.useMutation();
  const googleExchange = trpc.auth.googleExchange.useMutation();
  const googleAvailable = trpc.auth.googleAvailable.useQuery(undefined, { retry: false, staleTime: Infinity });
  const busy = login.isPending || signup.isPending || requestReset.isPending || completeReset.isPending || googleExchange.isPending;

  useEffect(() => {
    setMode(current => (current === 'reset' ? current : routeMode));
    setErrors({});
    setNotice(null);
  }, [routeMode]);

  // Reset links carry the token in the fragment, which never reaches server logs.
  useEffect(() => {
    const consume = () => {
      const token = new URLSearchParams(window.location.hash.slice(1)).get('resetToken');
      if (!token) return;
      setResetToken(token);
      setMode('reset');
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    };
    consume();
    window.addEventListener('hashchange', consume);
    return () => window.removeEventListener('hashchange', consume);
  }, []);

  // Google sends the browser back with a one-time code (or an error) in the fragment.
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const code = params.get('googleCode');
    const failure = params.get('googleError');
    if (!code && !failure) return;
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    if (failure) {
      setNotice({ tone: 'bad', text: GOOGLE_ERRORS[failure] || GOOGLE_ERRORS.failed });
      return;
    }
    googleExchange
      .mutateAsync({ code: code! })
      .then(result => {
        saveSessionCredentials(result);
        onLogin({ id: result.user.id, email: result.user.email, organizationId: result.user.lastWorkspaceId || undefined });
      })
      .catch(err => setNotice({ tone: 'bad', text: errorMessage(err, GOOGLE_ERRORS.failed) }));
    // Runs once on arrival; the fragment is cleared above so it cannot repeat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setCheckedEmail(email.trim().toLowerCase()), 350);
    return () => clearTimeout(timer);
  }, [email]);

  const availability = trpc.auth.checkEmailAvailability.useQuery(
    { email: checkedEmail },
    { enabled: mode === 'signup' && EMAIL.test(checkedEmail), retry: false, staleTime: 5000 },
  );
  const emailTaken = mode === 'signup' && EMAIL.test(checkedEmail) && availability.data?.exists === true;

  const clearForm = () => {
    setErrors({});
    setNotice(null);
    setPassword('');
    setConfirm('');
    setResetSent(false);
  };

  const switchTo = (next: Mode) => {
    clearForm();
    if ((next === 'signin' || next === 'signup') && next !== routeMode) navigate(next === 'signin' ? '/signin' : '/signup', { replace: true });
    setMode(next);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setNotice(null);
    const found: Record<string, string> = {};
    const address = email.trim().toLowerCase();

    if (mode !== 'reset' && !EMAIL.test(address)) found.email = 'Enter your email address.';
    if (mode === 'signup' && !name.trim()) found.name = 'Tell us what to call you.';
    if (mode === 'signin' && !password) found.password = 'Enter your password.';
    if ((mode === 'signup' || mode === 'reset') && password.length < 10) found.password = 'Use at least 10 characters.';
    if ((mode === 'signup' || mode === 'reset') && confirm !== password) found.confirm = 'The two passwords do not match.';
    if (mode === 'signup' && emailTaken) found.email = 'An account already uses this email. Sign in instead.';
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.auth__form [aria-invalid="true"]')?.focus());
      return;
    }

    try {
      if (mode === 'forgot') {
        await requestReset.mutateAsync({ email: address });
        setResetSent(true);
        return;
      }
      if (mode === 'reset') {
        await completeReset.mutateAsync({ token: resetToken, newPassword: password });
        setPassword('');
        setConfirm('');
        setMode('signin');
        navigate('/signin', { replace: true });
        setNotice({ tone: 'ok', text: 'Your password is set. Sign in with it now.' });
        return;
      }
      const result =
        mode === 'signup'
          ? await signup.mutateAsync({ email: address, password, confirmPassword: confirm, displayName: name.trim() })
          : await login.mutateAsync({ email: address, password });
      if (result.success && result.user) {
        saveSessionCredentials(result);
        onLogin({ id: result.user.id, email: result.user.email, organizationId: result.user.lastWorkspaceId || undefined });
      } else {
        setNotice({ tone: 'bad', text: 'That email and password do not match an account.' });
      }
    } catch (err) {
      setNotice({ tone: 'bad', text: errorMessage(err, 'Something went wrong. Try again.') });
    }
  };

  const demo = async (role: DemoRole) => {
    setNotice(null);
    setDemoBusy(role);
    try {
      await onDemoLogin(role);
    } catch (err) {
      setNotice({ tone: 'bad', text: errorMessage(err, 'The demo did not open.') });
    } finally {
      setDemoBusy(null);
    }
  };

  const title =
    mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Reset your password' : mode === 'reset' ? 'Choose a new password' : 'Sign in to Ratecap';

  return (
    <div className="auth">
      <aside className="auth__rig theme-rig">
        <Link to="/" className="auth__brand" aria-label="Ratecap home">
          <BrandLogo height={28} />
        </Link>
        <div className="auth__pitch">
          <h2>Load tests with a hard ceiling, and a report you can hand over.</h2>
          <dl className="auth__spec">
            <div>
              <dt>Virtual users</dt>
              <dd className="mono">up to {LIMITS.MAX_VIRTUAL_USERS}</dd>
            </div>
            <div>
              <dt>Run length</dt>
              <dd className="mono">up to {fmtSeconds(LIMITS.MAX_DURATION_SECONDS)}</dd>
            </div>
            <div>
              <dt>Request rate</dt>
              <dd className="mono">never above {LIMITS.MAX_REQUESTS_PER_SECOND} req/s</dd>
            </div>
            <div>
              <dt>Result</dt>
              <dd>A score out of 100 with every number behind it</dd>
            </div>
          </dl>
        </div>
        <section className="auth__demo" aria-labelledby="demo-title">
          <h2 id="demo-title">Look around first</h2>
          <p>Open a read-only workspace filled with sample data. Nothing is sent anywhere.</p>
          <div className="auth__demo-buttons">
            <Button disabled={!!demoBusy} onClick={() => void demo('owner')}>
              {demoBusy === 'owner' ? 'Opening…' : 'Demo as an owner'}
            </Button>
            <Button variant="ghost" disabled={!!demoBusy} onClick={() => void demo('tester')}>
              {demoBusy === 'tester' ? 'Opening…' : 'Demo as a tester'}
            </Button>
          </div>
        </section>
      </aside>

      <main id="main" className="auth__pad theme-pad">
        <Link to="/" className="auth__pad-brand" aria-label="Ratecap home">
          <BrandLogo height={24} />
        </Link>
        <div className="auth__panel">
          {(mode === 'signin' || mode === 'signup') && (
            <nav className="auth__switch" aria-label="Account">
              <Link to="/signin" replace aria-current={mode === 'signin' ? 'page' : undefined} onClick={clearForm}>
                Sign in
              </Link>
              <Link to="/signup" replace aria-current={mode === 'signup' ? 'page' : undefined} onClick={clearForm}>
                Create account
              </Link>
            </nav>
          )}
          <h1>{title}</h1>
          {mode === 'forgot' && !resetSent && <p className="auth__lede">Enter the email you signed up with and we will send a link to set a new password.</p>}

          {notice && (
            <Notice tone={notice.tone} live>
              {notice.text}
            </Notice>
          )}

          {mode === 'forgot' && resetSent ? (
            <div className="auth__form">
              <Notice tone="ok" title="Check your email." live>
                If an account uses {email.trim()}, a reset link is on its way. It works for 15 minutes.
              </Notice>
              <Button variant="ghost" onClick={() => switchTo('signin')}>
                Back to sign in
              </Button>
            </div>
          ) : (
            <>
            {(mode === 'signin' || mode === 'signup') && googleAvailable.data?.available && (
              <div className="auth__alt">
                <LinkButton
                  href={`${API_BASE}/auth/google/start?mode=${mode}`}
                  size="lg"
                  block
                  className="auth__google"
                  aria-disabled={busy || undefined}
                  onClick={event => busy && event.preventDefault()}
                >
                  <GoogleMark />
                  Continue with Google
                </LinkButton>
                <p className="auth__or">
                  <span>or use your email</span>
                </p>
              </div>
            )}
            <form className="auth__form" onSubmit={submit} noValidate>
              {mode === 'signup' && (
                <TextField label="Your name" autoComplete="name" value={name} error={errors.name} onChange={event => setName(event.target.value)} />
              )}
              {mode !== 'reset' && (
                <TextField
                  label={mode === 'signup' ? 'Work email' : 'Email'}
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  error={errors.email || (emailTaken ? 'An account already uses this email. Sign in instead.' : undefined)}
                  onChange={event => setEmail(event.target.value)}
                />
              )}
              {(mode === 'signin' || mode === 'signup' || mode === 'reset') && (
                <PasswordField
                  label={mode === 'reset' ? 'New password' : 'Password'}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  hint={mode === 'signin' ? undefined : 'At least 10 characters.'}
                  error={errors.password}
                  onChange={setPassword}
                />
              )}
              {(mode === 'signup' || mode === 'reset') && (
                <PasswordField label="Password again" autoComplete="new-password" value={confirm} error={errors.confirm} onChange={setConfirm} />
              )}
              {mode === 'signin' && (
                <button type="button" className="auth__forgot" onClick={() => switchTo('forgot')}>
                  Forgot your password?
                </button>
              )}
              {mode === 'signup' && <p className="auth__terms">By creating an account you agree to test only systems you own or are allowed to test.</p>}
              <Button type="submit" variant="primary" size="lg" block disabled={busy}>
                {busy
                  ? 'Working…'
                  : mode === 'signup'
                    ? 'Create account'
                    : mode === 'forgot'
                      ? 'Send reset link'
                      : mode === 'reset'
                        ? 'Set new password'
                        : 'Sign in'}
              </Button>
              {(mode === 'forgot' || mode === 'reset') && (
                <Button variant="ghost" onClick={() => switchTo('signin')}>
                  Back to sign in
                </Button>
              )}
            </form>
            </>
          )}
        </div>
        <p className="auth__home">
          <Link to="/" className="text-link">
            Back to the Ratecap homepage
          </Link>
        </p>
      </main>
    </div>
  );
}
