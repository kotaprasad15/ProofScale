import { router, tenantProcedure, requireOrgPermission } from "../trpc.js";
import { CreateProjectSchema, UpdateProjectSchema } from "@proofscale/shared";
import { projects, projectMembers } from "@proofscale/db";
import { eq, and } from "drizzle-orm";
import crypto from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

export const projectsRouter = router({
  list: tenantProcedure.query(async ({ ctx }) => {
    return ctx.db
      .select()
      .from(projects)
      .where(eq(projects.organizationId, ctx.organizationId))
      .then(async rows => {
        if (['owner', 'admin'].includes(ctx.orgRole)) return rows;
        const memberships = await ctx.db.select().from(projectMembers).where(and(eq(projectMembers.userId, ctx.user.id), eq(projectMembers.status, 'active')));
        const allowed = new Set(memberships.map(member => member.projectId));
        return rows.filter(project => allowed.has(project.id));
      });
  }),

  getById: tenantProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const [proj] = await ctx.db
        .select()
        .from(projects)
        .where(and(eq(projects.id, input.id), eq(projects.organizationId, ctx.organizationId)));

      if (!proj) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Project not found." });
      }

      return proj;
    }),

  create: requireOrgPermission('createProject')
    .input(CreateProjectSchema)
    .mutation(async ({ ctx, input }) => {
      const projectId = `proj_${crypto.randomUUID().slice(0, 8)}`;

      const [newProj] = await ctx.db
        .insert(projects)
        .values({
          id: projectId,
          organizationId: ctx.organizationId,
          name: input.name,
          description: input.description,
          environment: input.environment
        })
        .returning();

      await ctx.db.insert(projectMembers).values({ id: `pmem_${crypto.randomUUID()}`, projectId, userId: ctx.user.id, role: 'owner', status: 'active' });

      return newProj;
    })
});
