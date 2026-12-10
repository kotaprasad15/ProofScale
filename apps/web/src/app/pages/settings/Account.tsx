import { useEffect, useState } from 'react';
import { errorMessage } from '../../../lib/format';
import { useTheme } from '../../../lib/theme';
import { Button } from '../../../ui/Button';
import { Notice } from '../../../ui/Feedback';
import { Choice, TextField } from '../../../ui/Field';
import { trpc } from '../../../utils/trpc';
import { useWorkspace } from '../../context';

function roleLabel(role: string | null) {
  if (!role) return 'Member';
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function Profile() {
  const { displayName, userEmail, orgName, orgRole, isDemo } = useWorkspace();
  const utils = trpc.useUtils();
  const [name, setName] = useState(displayName ?? '');
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const update = trpc.auth.updateProfile.useMutation();
  useEffect(() => setName(displayName ?? ''), [displayName]);

  const save = async () => {
    setMessage(null);
    if (!name.trim()) return setMessage({ tone: 'bad', text: 'Enter a display name.' });
    try {
      await update.mutateAsync({ displayName: name.trim() });
      await utils.auth.me.invalidate();
      setMessage({ tone: 'ok', text: 'Saved.' });
    } catch (err) {
      setMessage({ tone: 'bad', text: errorMessage(err, 'Your name could not be saved.') });
    }
  };

  return (
    <section className="panel settings-card" aria-labelledby="profile-title">
      <div className="panel__head">
        <h2 id="profile-title">Profile</h2>
      </div>
      <form
        className="panel__body form-stack"
        onSubmit={event => {
          event.preventDefault();
          void save();
        }}
      >
        <dl className="kv">
          <dt>Email</dt>
          <dd>{userEmail}</dd>
          <dt>Workspace</dt>
          <dd>{orgName}</dd>
          <dt>Role</dt>
          <dd>{roleLabel(orgRole)}</dd>
        </dl>
        <TextField label="Display name" value={name} maxLength={60} autoComplete="name" onChange={event => setName(event.target.value)} />
        {message && (
          <Notice tone={message.tone} live>
            {message.text}
          </Notice>
        )}
        <div>
          <Button type="submit" variant="primary" disabled={update.isPending || isDemo || name.trim() === (displayName ?? '')}>
            {update.isPending ? 'Saving…' : 'Save name'}
          </Button>
        </div>
      </form>
    </section>
  );
}

function Password() {
  const { isDemo } = useWorkspace();
  const change = trpc.auth.changePassword.useMutation();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ next?: string; confirm?: string }>({});
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);

  const submit = async () => {
    setMessage(null);
    const found: typeof errors = {};
    if (next.length < 10) found.next = 'Use at least 10 characters.';
    if (confirm !== next) found.confirm = 'The two new passwords do not match.';
    setErrors(found);
    if (Object.keys(found).length) return;
    try {
      await change.mutateAsync({ currentPassword: current, newPassword: next });
      setCurrent('');
      setNext('');
      setConfirm('');
      setMessage({ tone: 'ok', text: 'Password changed.' });
    } catch (err) {
      setMessage({ tone: 'bad', text: errorMessage(err, 'The password could not be changed.') });
    }
  };

  return (
    <section className="panel settings-card" aria-labelledby="password-title">
      <div className="panel__head">
        <h2 id="password-title">Password</h2>
      </div>
      <form
        className="panel__body form-stack"
        onSubmit={event => {
          event.preventDefault();
          void submit();
        }}
      >
        <TextField label="Current password" type="password" autoComplete="current-password" value={current} onChange={event => setCurrent(event.target.value)} />
        <div className="form-grid">
          <TextField
            label="New password"
            type="password"
            autoComplete="new-password"
            hint="At least 10 characters."
            value={next}
            error={errors.next}
            onChange={event => setNext(event.target.value)}
          />
          <TextField
            label="New password again"
            type="password"
            autoComplete="new-password"
            value={confirm}
            error={errors.confirm}
            onChange={event => setConfirm(event.target.value)}
          />
        </div>
        {message && (
          <Notice tone={message.tone} live>
            {message.text}
          </Notice>
        )}
        <div>
          <Button type="submit" disabled={change.isPending || isDemo || !current || !next}>
            {change.isPending ? 'Changing…' : 'Change password'}
          </Button>
        </div>
      </form>
    </section>
  );
}

function Appearance() {
  const { theme, setTheme } = useTheme();
  return (
    <section className="panel settings-card" aria-labelledby="appearance-title">
      <div className="panel__head">
        <h2 id="appearance-title">Appearance</h2>
      </div>
      <div className="panel__body">
        <div className="choices choices--2" role="radiogroup" aria-labelledby="appearance-title">
          <Choice name="theme" value="dark" checked={theme === 'dark'} onChange={() => setTheme('dark')} title="Rig" description="Dark slate, easier on the eyes during long runs." />
          <Choice name="theme" value="light" checked={theme === 'light'} onChange={() => setTheme('light')} title="Pad" description="Light engineering paper, best for reading reports." />
        </div>
      </div>
    </section>
  );
}

export function AccountSection() {
  const { logout } = useWorkspace();
  return (
    <div className="settings-stack">
      <Profile />
      <Password />
      <Appearance />
      <section className="panel settings-card" aria-labelledby="session-title">
        <div className="panel__head">
          <h2 id="session-title">Session</h2>
        </div>
        <div className="panel__body settings-row">
          <p className="muted">Signing out ends this session on this device.</p>
          <Button onClick={logout}>Sign out</Button>
        </div>
      </section>
    </div>
  );
}
