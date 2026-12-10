import { useState } from 'react';
import { errorMessage } from '../../lib/format';
import { BrandLogo, ThemeToggle } from '../../ui/Brand';
import { Button } from '../../ui/Button';
import { Notice } from '../../ui/Feedback';
import { Choice, TextAreaField, TextField } from '../../ui/Field';
import { trpc } from '../../utils/trpc';

type Path = 'create' | 'invite' | 'request';

export function Onboarding({ onComplete, onLogout, email }: { onComplete: () => void; onLogout: () => void; email: string }) {
  const [path, setPath] = useState<Path>('create');
  const [orgName, setOrgName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [token, setToken] = useState('');
  const [workspaceId, setWorkspaceId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [requested, setRequested] = useState(false);
  const create = trpc.auth.createOrganizationOnboarding.useMutation();
  const accept = trpc.auth.acceptInvitation.useMutation();
  const request = trpc.auth.requestTesterAccess.useMutation();
  const busy = create.isPending || accept.isPending || request.isPending;

  const submit = async () => {
    setError(null);
    try {
      if (path === 'create') {
        if (orgName.trim().length < 2) return setError('Name the workspace, for example your company or team.');
        await create.mutateAsync({
          name: orgName.trim(),
          displayName: displayName.trim() || undefined,
          initialProjectName: projectName.trim() || undefined,
        });
        onComplete();
      } else if (path === 'invite') {
        if (token.trim().length < 10) return setError('Paste the whole invitation code you were sent.');
        await accept.mutateAsync({ token: token.trim() });
        onComplete();
      } else {
        if (!workspaceId.trim()) return setError('Enter the workspace ID a teammate gave you.');
        await request.mutateAsync({ organizationId: workspaceId.trim(), message: message.trim() || undefined });
        setRequested(true);
      }
    } catch (err) {
      setError(errorMessage(err, 'That did not work. Check the details and try again.'));
    }
  };

  return (
    <div className="onboard">
      <header className="onboard__bar">
        <BrandLogo height={26} />
        <div className="onboard__account">
          <span className="muted">{email}</span>
          <ThemeToggle />
          <Button size="sm" variant="ghost" onClick={onLogout}>
            Sign out
          </Button>
        </div>
      </header>
      <main id="main" className="onboard__main">
        <div className="onboard__intro">
          <h1>Set up your workspace</h1>
          <p>A workspace holds your team, your targets and every report. Create one, or join the one your team already uses.</p>
        </div>
        <form
          className="panel onboard__form"
          onSubmit={event => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="choices onboard__paths" role="radiogroup" aria-label="How do you want to start?">
            <Choice name="path" value="create" checked={path === 'create'} onChange={() => setPath('create')} title="Create a workspace" description="You will be its owner." />
            <Choice name="path" value="invite" checked={path === 'invite'} onChange={() => setPath('invite')} title="I have an invitation" description="Paste the code you were sent." />
            <Choice name="path" value="request" checked={path === 'request'} onChange={() => setPath('request')} title="Ask to join" description="An admin approves you as a tester." />
          </div>

          {path === 'create' && (
            <div className="form-stack">
              <TextField label="Workspace name" value={orgName} placeholder="Acme Payments" autoComplete="organization" onChange={event => setOrgName(event.target.value)} />
              <div className="form-grid">
                <TextField label="Your name" optional value={displayName} autoComplete="name" onChange={event => setDisplayName(event.target.value)} />
                <TextField label="First project" optional value={projectName} placeholder="Checkout API" onChange={event => setProjectName(event.target.value)} />
              </div>
            </div>
          )}
          {path === 'invite' && (
            <TextField label="Invitation code" mono value={token} spellCheck={false} autoCapitalize="off" onChange={event => setToken(event.target.value)} />
          )}
          {path === 'request' &&
            (requested ? (
              <Notice tone="ok" title="Request sent." live>
                An admin of that workspace will review it. Sign in again once they approve you.
              </Notice>
            ) : (
              <div className="form-stack">
                <TextField
                  label="Workspace ID"
                  mono
                  value={workspaceId}
                  spellCheck={false}
                  autoCapitalize="off"
                  hint="A teammate can copy it from Settings, Team."
                  onChange={event => setWorkspaceId(event.target.value)}
                />
                <TextAreaField label="Message for the admin" optional rows={3} maxLength={500} value={message} onChange={event => setMessage(event.target.value)} />
              </div>
            ))}

          {error && <Notice tone="bad">{error}</Notice>}
          {!(path === 'request' && requested) && (
            <div>
              <Button type="submit" variant="primary" size="lg" disabled={busy}>
                {busy ? 'Working…' : path === 'create' ? 'Create workspace' : path === 'invite' ? 'Join workspace' : 'Send request'}
              </Button>
            </div>
          )}
        </form>
      </main>
    </div>
  );
}
