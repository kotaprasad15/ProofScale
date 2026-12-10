import { Copy } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { Dialog } from '../../../ui/Dialog';
import { Empty, LoadingBlock, Notice } from '../../../ui/Feedback';
import { SelectField, TextField } from '../../../ui/Field';
import { trpc } from '../../../utils/trpc';
import { useCan, useWorkspace } from '../../context';

type Role = 'owner' | 'admin' | 'member' | 'tester';

const ROLES: Array<{ value: Exclude<Role, 'owner'>; label: string; note: string }> = [
  { value: 'admin', label: 'Admin', note: 'Manages people, plans and targets.' },
  { value: 'member', label: 'Member', note: 'Sees projects they are added to.' },
  { value: 'tester', label: 'Tester', note: 'Runs approved plans and reads reports.' },
];

function roleName(role: string) {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function Invite() {
  const { orgId, isDemo } = useWorkspace();
  const utils = trpc.useUtils();
  const invite = trpc.organizations.inviteMember.useMutation();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Exclude<Role, 'owner'>>('member');
  const [code, setCode] = useState<{ email: string; token: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!orgId) return;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter the email address of the person to invite.');
    try {
      const result = await invite.mutateAsync({ organizationId: orgId, email: email.trim(), role });
      setCode({ email: email.trim(), token: result.rawToken });
      setEmail('');
      void utils.organizations.listMembers.invalidate();
    } catch (err) {
      setError(errorMessage(err, 'The invitation could not be created.'));
    }
  };

  return (
    <section className="panel settings-card" aria-labelledby="invite-title">
      <div className="panel__head">
        <h2 id="invite-title">Invite someone</h2>
      </div>
      <form
        className="panel__body form-stack"
        onSubmit={event => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="form-grid">
          <TextField label="Email" type="email" autoComplete="off" value={email} onChange={event => setEmail(event.target.value)} />
          <SelectField label="Role" value={role} hint={ROLES.find(item => item.value === role)?.note} onChange={event => setRole(event.target.value as Exclude<Role, 'owner'>)}>
            {ROLES.map(item => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </SelectField>
        </div>
        {error && <Notice tone="bad">{error}</Notice>}
        <div>
          <Button type="submit" variant="primary" disabled={invite.isPending || isDemo}>
            {invite.isPending ? 'Creating…' : 'Create invitation'}
          </Button>
        </div>
        {code && (
          <div className="invite-code" role="status">
            <p>
              Send this invitation code to <strong>{code.email}</strong>. They enter it after signing up, under “I have an invitation”. It is shown only once.
            </p>
            <div className="share-link__row">
              <input className="input input--mono" readOnly value={code.token} aria-label="Invitation code" onFocus={event => event.target.select()} />
              <Button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(code.token);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                <Copy size={16} aria-hidden="true" />
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
          </div>
        )}
      </form>
    </section>
  );
}

function Requests() {
  const utils = trpc.useUtils();
  const requests = trpc.accessRequests.listForReview.useQuery();
  const approve = trpc.accessRequests.approve.useMutation();
  const deny = trpc.accessRequests.deny.useMutation();
  const [error, setError] = useState<string | null>(null);
  const { isDemo } = useWorkspace();
  const list = requests.data ?? [];
  if (requests.isLoading || !list.length) return null;

  const act = async (work: () => Promise<unknown>) => {
    setError(null);
    try {
      await work();
      void utils.accessRequests.listForReview.invalidate();
      void utils.organizations.listMembers.invalidate();
    } catch (err) {
      setError(errorMessage(err, 'That did not work. Try again.'));
    }
  };

  return (
    <section className="panel settings-card" aria-labelledby="requests-title">
      <div className="panel__head">
        <h2 id="requests-title">Asking to join</h2>
        <p>Approved people join as testers.</p>
      </div>
      <ul className="people">
        {list.map(request => (
          <li key={request.id} className="people__row">
            <div className="cell-main">
              <strong>{request.userEmail}</strong>
              <span>{request.message || 'No message'}</span>
            </div>
            <span className="row-actions">
              <Button size="sm" variant="primary" disabled={isDemo || approve.isPending} onClick={() => void act(() => approve.mutateAsync({ requestId: request.id, role: 'tester' }))}>
                Approve
              </Button>
              <Button size="sm" variant="ghost" disabled={isDemo || deny.isPending} onClick={() => void act(() => deny.mutateAsync({ requestId: request.id }))}>
                Decline
              </Button>
            </span>
          </li>
        ))}
      </ul>
      {error && (
        <div className="panel__body">
          <Notice tone="bad">{error}</Notice>
        </div>
      )}
    </section>
  );
}

export function TeamSection() {
  const { orgId, orgName, userEmail, isDemo } = useWorkspace();
  const can = useCan();
  const utils = trpc.useUtils();
  const members = trpc.organizations.listMembers.useQuery();
  const changeRole = trpc.organizations.changeMemberRole.useMutation();
  const transfer = trpc.organizations.transferOwnership.useMutation();
  const [error, setError] = useState<string | null>(null);
  const [transferTo, setTransferTo] = useState('');
  const [confirmTransfer, setConfirmTransfer] = useState(false);
  const list = members.data ?? [];
  const canManage = can('manageMembers');
  const transferTarget = list.find(member => member.userId === transferTo);

  const setRole = async (memberId: string, newRole: Role) => {
    if (!orgId) return;
    setError(null);
    try {
      await changeRole.mutateAsync({ organizationId: orgId, memberId, newRole });
      void utils.organizations.listMembers.invalidate();
    } catch (err) {
      setError(errorMessage(err, 'The role could not be changed.'));
    }
  };

  return (
    <div className="settings-stack">
      <section className="panel settings-card" aria-labelledby="members-title">
        <div className="panel__head">
          <h2 id="members-title">People in {orgName}</h2>
          <p>{list.length ? `${list.length} ${list.length === 1 ? 'person' : 'people'}` : ''}</p>
        </div>
        {orgId && (
          <p className="panel__body workspace-id">
            Workspace ID <code className="mono">{orgId}</code>
            <span className="muted">Someone without an invitation can use it to ask to join.</span>
          </p>
        )}
        {members.isLoading ? (
          <LoadingBlock label="Loading people" />
        ) : members.isError ? (
          <div className="panel__body">
            <Notice tone="bad">{members.error.message}</Notice>
          </div>
        ) : !list.length ? (
          <Empty title="Only you so far">Invite teammates below to share plans and reports.</Empty>
        ) : (
          <ul className="people">
            {list.map(member => (
              <li key={member.id} className="people__row">
                <div className="cell-main">
                  <strong>
                    {member.userEmail}
                    {member.userEmail === userEmail && <span className="tag">You</span>}
                  </strong>
                  <span>{member.status === 'active' ? 'Active' : roleName(member.status)}</span>
                </div>
                {canManage && member.role !== 'owner' && member.userEmail !== userEmail ? (
                  <label className="people__role">
                    <span className="sr-only">Role for {member.userEmail}</span>
                    <select className="select" value={member.role} disabled={changeRole.isPending || isDemo} onChange={event => void setRole(member.id, event.target.value as Role)}>
                      {ROLES.map(item => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <span className="tag">{roleName(member.role)}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && (
          <div className="panel__body">
            <Notice tone="bad">{error}</Notice>
          </div>
        )}
      </section>

      {canManage && <Invite />}
      {canManage && <Requests />}

      {can('manageOrganization') && list.some(member => member.role !== 'owner') && (
        <section className="panel settings-card settings-card--danger" aria-labelledby="transfer-title">
          <div className="panel__head">
            <h2 id="transfer-title">Transfer ownership</h2>
            <p>The owner is the only person who can do this again.</p>
          </div>
          <div className="panel__body form-stack">
            <SelectField label="New owner" value={transferTo} onChange={event => setTransferTo(event.target.value)}>
              <option value="">Choose a person</option>
              {list
                .filter(member => member.role !== 'owner')
                .map(member => (
                  <option key={member.userId} value={member.userId}>
                    {member.userEmail}
                  </option>
                ))}
            </SelectField>
            <div>
              <Button variant="quiet-danger" disabled={!transferTo || isDemo} onClick={() => setConfirmTransfer(true)}>
                Transfer ownership
              </Button>
            </div>
          </div>
        </section>
      )}

      <Dialog
        open={confirmTransfer && !!transferTarget}
        onClose={() => setConfirmTransfer(false)}
        role="alertdialog"
        title={`Make ${transferTarget?.userEmail ?? 'them'} the owner?`}
        description={`They take over ${orgName}, including the power to transfer it again. You cannot undo this yourself.`}
        actions={
          <>
            <Button variant="ghost" onClick={() => setConfirmTransfer(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={transfer.isPending}
              onClick={async () => {
                setError(null);
                try {
                  await transfer.mutateAsync({ newOwnerUserId: transferTo });
                  setConfirmTransfer(false);
                  setTransferTo('');
                  void utils.organizations.listMembers.invalidate();
                  void utils.auth.me.invalidate();
                } catch (err) {
                  setConfirmTransfer(false);
                  setError(errorMessage(err, 'Ownership could not be transferred.'));
                }
              }}
            >
              {transfer.isPending ? 'Transferring…' : 'Transfer ownership'}
            </Button>
          </>
        }
      />
    </div>
  );
}
