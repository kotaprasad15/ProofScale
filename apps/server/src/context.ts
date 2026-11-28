import { db, organizationMembers, projectMembers, projects } from '@proofscale/db';
import { eq, and } from 'drizzle-orm';
import { evaluatePermissions, UserPermissions } from '@proofscale/shared';
import { headerValue, resolveSession } from './services/sessionService.js';

export interface Context {
  db: typeof db;
  user: { id: string; email: string; displayName?: string | null; role: string; onboardingStatus: string; lastWorkspaceId?: string | null } | null;
  organizationId?: string | null;
  projectId?: string | null;
  orgRole?: string | null;
  projectRole?: string | null;
  permissions: UserPermissions;
  sessionId?: string | null;
  csrfToken?: string | null;
  req?: any;
  res?: any;
}

export async function createContext({ req, res }: { req: any; res?: any }): Promise<Context> {
  const authenticated = await resolveSession(req || {});
  // Context is also returned by auth.me; never expose the database's credential fields.
  const identity = authenticated?.user;
  const user: Context['user'] = identity ? {
    id: identity.id,
    email: identity.email,
    displayName: identity.displayName,
    role: identity.role,
    onboardingStatus: identity.onboardingStatus,
    lastWorkspaceId: identity.lastWorkspaceId
  } : null;
  let organizationId = headerValue(req?.headers?.['x-organization-id']) || user?.lastWorkspaceId || null;
  let projectId = headerValue(req?.headers?.['x-project-id']) || null;
  let orgRole: string | null = null;
  let projectRole: string | null = null;
  if (user) {
    if (!organizationId) {
      const [first] = await db.select().from(organizationMembers)
        .where(and(eq(organizationMembers.userId, user.id), eq(organizationMembers.status, 'active')));
      organizationId = first?.organizationId || null;
    }
    if (organizationId) {
      const [membership] = await db.select().from(organizationMembers)
        .where(and(eq(organizationMembers.userId, user.id), eq(organizationMembers.organizationId, organizationId), eq(organizationMembers.status, 'active')));
      orgRole = membership?.role || null;
      if (projectId && orgRole) {
        const [membership] = await db.select({ role: projectMembers.role }).from(projectMembers)
          .innerJoin(projects, eq(projectMembers.projectId, projects.id))
          .where(and(eq(projectMembers.userId, user.id), eq(projectMembers.projectId, projectId),
            eq(projects.organizationId, organizationId), eq(projectMembers.status, 'active')));
        projectRole = membership?.role || null;
      }
    }
  } else {
    organizationId = null;
    projectId = null;
  }
  return { db, user, organizationId, projectId, orgRole, projectRole,
    permissions: evaluatePermissions(orgRole, projectRole), sessionId: authenticated?.session.id || null,
    csrfToken: authenticated?.session.csrfToken || null, req, res };
}
