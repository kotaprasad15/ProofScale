import { TRPCError } from '@trpc/server';
import { projects, projectMembers, testPlans, targets, testRuns, reportShares, readinessPolicies, baselines, assessmentSchedules, invitations, accessRequests, organizationMembers } from '@proofscale/db';
import { and, eq } from 'drizzle-orm';
import { evaluatePermissions, CapabilityName } from '@proofscale/shared';
import type { Context } from '../context.js';

function denied(): never { throw new TRPCError({ code: 'FORBIDDEN', message: 'You are not authorized to access this resource.' }); }
function inaccessible(): never { throw new TRPCError({ code: 'NOT_FOUND', message: 'Resource not found.' }); }

export async function requireOrganizationMembership(ctx: Context, organizationId: string) {
  if (!ctx.user) denied();
  const [member] = await ctx.db.select().from(organizationMembers).where(and(
    eq(organizationMembers.userId, ctx.user.id), eq(organizationMembers.organizationId, organizationId), eq(organizationMembers.status, 'active')));
  if (!member) denied();
  return member;
}

/** Resolves the role on the resource's actual project, never on a client-selected project. */
export async function authorizeProject(ctx: Context, projectId: string, capability: CapabilityName = 'viewProject') {
  if (!ctx.user || !ctx.organizationId || !ctx.orgRole) denied();
  const [project] = await ctx.db.select().from(projects).where(eq(projects.id, projectId));
  if (!project || project.organizationId !== ctx.organizationId) inaccessible();
  const [member] = await ctx.db.select().from(projectMembers).where(and(eq(projectMembers.projectId, projectId),
    eq(projectMembers.userId, ctx.user.id), eq(projectMembers.status, 'active')));
  const permissions = evaluatePermissions(ctx.orgRole, member?.role);
  if (!permissions.viewProject) inaccessible();
  if (!permissions[capability]) denied();
  return { projectId, projectRole: member?.role || null, permissions };
}

type Resource = 'project' | 'target' | 'plan' | 'run' | 'share' | 'policy' | 'baseline' | 'schedule';

async function projectFor(ctx: Context, resource: Resource, id: string): Promise<string> {
  if (resource === 'project') return id;
  if (resource === 'share') {
    const [row] = await ctx.db.select().from(reportShares).where(eq(reportShares.id, id));
    if (!row) inaccessible();
    return projectFor(ctx, 'run', row.runId);
  }
  if (resource === 'run') {
    const [row] = await ctx.db.select().from(testRuns).where(eq(testRuns.id, id));
    if (!row) inaccessible();
    return projectFor(ctx, 'plan', row.planId);
  }
  const table = { target: targets, plan: testPlans, policy: readinessPolicies, baseline: baselines, schedule: assessmentSchedules }[resource];
  const [row] = await ctx.db.select({ projectId: table.projectId }).from(table as any).where(eq(table.id, id));
  if (!row) inaccessible();
  return row.projectId;
}

/** All tenant procedures enforce every supplied resource reference before entering a resolver. */
export async function scopeTenantResources(ctx: Context, path: string, rawInput: unknown) {
  const input = rawInput && typeof rawInput === 'object' ? rawInput as Record<string, unknown> : {};
  for (const key of ['organizationId', 'orgId']) {
    if (typeof input[key] === 'string' && input[key] !== ctx.organizationId) denied();
  }
  const namespace = path.split('.')[0];
  const projectNamespaces = ['projects', 'targets', 'testPlans', 'runs', 'reports', 'policies', 'baselines', 'telemetry', 'schedules'];
  const references: [string, Resource][] = [];
  if (projectNamespaces.includes(namespace) || namespace === 'organizations') {
    references.push(['projectId', 'project']);
    if (projectNamespaces.includes(namespace)) {
      references.push(['planId', 'plan'], ['testPlanId', 'plan'], ['targetId', 'target'], ['runId', 'run'],
        ['baselineRunId', 'run'], ['currentRunId', 'run'], ['shareId', 'share'], ['baselineId', 'baseline'], ['scheduleId', 'schedule']);
      const idResource: Record<string, Resource> = { projects: 'project', targets: 'target', testPlans: 'plan', runs: 'run', policies: 'policy', baselines: 'baseline', schedules: 'schedule' };
      if (idResource[namespace]) references.push(['id', idResource[namespace]]);
    }
  }
  const projectIds = new Set<string>();
  for (const [key, resource] of references) {
    if (typeof input[key] === 'string') projectIds.add(await projectFor(ctx, resource, input[key] as string));
  }
  if (projectIds.size > 1) inaccessible();
  const projectId = [...projectIds][0];

  const organizationReferences = [
    ['memberId', organizationMembers], ['invitationId', invitations], ['requestId', accessRequests]
  ] as const;
  for (const [key, table] of organizationReferences) {
    if (typeof input[key] !== 'string') continue;
    const [row] = await ctx.db.select({ organizationId: table.organizationId }).from(table as any).where(eq(table.id, input[key] as string));
    if (!row || row.organizationId !== ctx.organizationId) inaccessible();
  }
  if (projectId) return authorizeProject(ctx, projectId);
  if (projectNamespaces.includes(namespace) && !['projects.list', 'projects.create', 'schedules.previewNextRun'].includes(path)) denied();
  return {};
}
