import { router, publicProcedure, protectedProcedure } from "../trpc.js";
import {
  CreateOrganizationSchema,
  AcceptInvitationSchema,
  RequestTesterAccessSchema,
  SelectWorkspaceSchema,
  UpdateProfileSchema,
  PasswordService,
  SessionSecurity,
  PasswordResetService,
  SecurityLogger,
  isDemoModeEnabled,
  evaluatePermissions
} from "@proofscale/shared";
import {
  users,
  organizations,
  organizationMembers,
  projects,
  projectMembers,
  invitations,
  accessRequests,
  auditEvents,
  sessions,
  passwordResetTokens
} from "@proofscale/db";
import { eq, and, gt, isNull, or } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { EmailService } from "../services/emailService.js";
import crypto from "node:crypto";
import { z } from "zod";
import { allowPasswordReset, consumeAuthRateLimit } from '../services/authRateLimiter.js';
import { authorizeProject } from '../services/resourceAuthorization.js';
import { googleConfig, redeemHandoff } from '../services/googleAuth.js';


/** Name given to a workspace's first project when onboarding leaves it empty. */
export const DEFAULT_PROJECT_NAME = "My first API";

export const authRouter = router({
  me: protectedProcedure.query(async ({ ctx }) => {
    // 1. Fetch user's organizations
    const orgMemberships = await ctx.db
      .select({
        membership: organizationMembers,
        organization: organizations
      })
      .from(organizationMembers)
      .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
      .where(
        and(
          eq(organizationMembers.userId, ctx.user.id),
          eq(organizationMembers.status, "active")
        )
      );

    // 2. Fetch accessible projects across organizations
    const userProjects = ctx.orgRole && ctx.organizationId ? await ctx.db
      .select({
        project: projects,
        memberRole: projectMembers.role
      })
      .from(projects)
      .leftJoin(
        projectMembers,
        and(
          eq(projectMembers.projectId, projects.id),
          eq(projectMembers.userId, ctx.user.id),
          eq(projectMembers.status, 'active')
        )
      ).where(and(eq(projects.organizationId, ctx.organizationId || ''),
        ['owner', 'admin'].includes(ctx.orgRole || '') ? undefined : eq(projectMembers.userId, ctx.user.id))) : [];

    const activeProject = userProjects.find(p => p.project.id === ctx.projectId) || userProjects[0];
    const activeProjectRole = activeProject?.memberRole || null;

    return {
      user: ctx.user,
      activeOrganizationId: ctx.organizationId,
      activeProjectId: activeProject?.project.id || null,
      orgRole: ctx.orgRole,
      projectRole: activeProjectRole,
      permissions: evaluatePermissions(ctx.orgRole, activeProjectRole),
      organizations: orgMemberships.map(m => ({
        id: m.organization.id,
        name: m.organization.name,
        slug: m.organization.slug,
        role: m.membership.role
      })),
      projects: userProjects.map(p => ({
        ...p.project,
        memberRole: p.memberRole || (ctx.orgRole === "owner" || ctx.orgRole === "admin" ? "owner" : null)
      }))
    };
  }),

  getOnboardingState: protectedProcedure.query(async ({ ctx }) => {
    const pendingInvites = await ctx.db
      .select({
        invitation: invitations,
        organization: organizations
      })
      .from(invitations)
      .innerJoin(organizations, eq(invitations.organizationId, organizations.id))
      .where(
        and(
          eq(invitations.email, ctx.user.email),
          eq(invitations.acceptedAt, null as any),
          eq(invitations.revokedAt, null as any)
        )
      );

    return {
      onboardingStatus: ctx.user.onboardingStatus,
      pendingInvitations: pendingInvites.map(i => ({
        id: i.invitation.id,
        organizationName: i.organization.name,
        role: i.invitation.role,
        expiresAt: i.invitation.expiresAt
      }))
    };
  }),

  createOrganizationOnboarding: protectedProcedure
    .input(CreateOrganizationSchema)
    .mutation(async ({ ctx, input }) => {
      const now = new Date();
      const orgId = `org_${crypto.randomUUID().slice(0, 8)}`;
      const slug = input.slug || input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

      // 1. Create Organization
      await ctx.db.insert(organizations).values({
        id: orgId,
        name: input.name,
        slug,
        ownerId: ctx.user.id,
        ownerUserId: ctx.user.id,
        status: "active"
      });

      // 2. Add User as Organization Owner
      await ctx.db.insert(organizationMembers).values({
        id: `mem_${crypto.randomUUID().slice(0, 8)}`,
        organizationId: orgId,
        userId: ctx.user.id,
        userEmail: ctx.user.email,
        role: "owner",
        status: "active"
      });

      // 3. Create the first project. Every workspace needs one before any
      // target, plan or run can exist, so an empty name gets a default.
      const createdProjectId = `proj_${crypto.randomUUID().slice(0, 8)}`;
      await ctx.db.insert(projects).values({
        id: createdProjectId,
        organizationId: orgId,
        ownerUserId: ctx.user.id,
        name: input.initialProjectName || DEFAULT_PROJECT_NAME,
        environment: "staging",
        status: "active"
      });

      await ctx.db.insert(projectMembers).values({
        id: `pmem_${crypto.randomUUID().slice(0, 8)}`,
        projectId: createdProjectId,
        userId: ctx.user.id,
        role: "owner",
        status: "active"
      });

      // 4. Update user onboardingStatus and lastWorkspaceId
      await ctx.db
        .update(users)
        .set({
          displayName: input.displayName || ctx.user.displayName,
          onboardingStatus: "completed",
          lastWorkspaceId: orgId,
          updatedAt: now
        })
        .where(eq(users.id, ctx.user.id));

      // 5. Record Audit Event
      await ctx.db.insert(auditEvents).values({
        id: `audit_${crypto.randomUUID().slice(0, 8)}`,
        actorUserId: ctx.user.id,
        organizationId: orgId,
        action: "organization.created",
        subject: `Created organization '${input.name}' during onboarding`,
        metadataJson: JSON.stringify({ slug, initialProjectId: createdProjectId })
      });

      return {
        organizationId: orgId,
        projectId: createdProjectId
      };
    }),

  acceptInvitation: protectedProcedure
    .input(AcceptInvitationSchema)
    .mutation(async ({ ctx, input }) => {
      const now = new Date();
      const tokenHash = crypto.createHash("sha256").update(input.token).digest("hex");

      const [invite] = await ctx.db
        .select()
        .from(invitations)
        .where(eq(invitations.tokenHash, tokenHash));

      if (!invite) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Invalid invitation link or token." });
      }

      if (invite.revokedAt) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This invitation has been revoked." });
      }

      if (invite.acceptedAt) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This invitation has already been accepted." });
      }

      if (now > invite.expiresAt) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This invitation has expired." });
      }

      // Add to organization members
      await ctx.db
        .insert(organizationMembers)
        .values({
          id: `mem_${crypto.randomUUID().slice(0, 8)}`,
          organizationId: invite.organizationId,
          userId: ctx.user.id,
          userEmail: ctx.user.email,
          role: invite.role as any,
          status: "active",
          invitedByUserId: invite.invitedByUserId
        })
        .onConflictDoNothing();

      // If scoped to a project, add to project members
      if (invite.projectId) {
        await ctx.db
          .insert(projectMembers)
          .values({
            id: `pmem_${crypto.randomUUID().slice(0, 8)}`,
            projectId: invite.projectId,
            userId: ctx.user.id,
            role: (invite.role === "tester" ? "tester" : "editor") as any,
            status: "active",
            invitedByUserId: invite.invitedByUserId
          })
          .onConflictDoNothing();
      }

      // Mark invitation as accepted
      await ctx.db
        .update(invitations)
        .set({ acceptedAt: now })
        .where(eq(invitations.id, invite.id));

      // Mark user onboarding completed
      await ctx.db
        .update(users)
        .set({
          onboardingStatus: "completed",
          lastWorkspaceId: invite.organizationId,
          updatedAt: now
        })
        .where(eq(users.id, ctx.user.id));

      // Audit Log
      await ctx.db.insert(auditEvents).values({
        id: `audit_${crypto.randomUUID().slice(0, 8)}`,
        actorUserId: ctx.user.id,
        organizationId: invite.organizationId,
        projectId: invite.projectId,
        action: "invitation.accepted",
        subject: `User accepted invitation with role '${invite.role}'`
      });

      return {
        success: true,
        organizationId: invite.organizationId,
        projectId: invite.projectId
      };
    }),

  requestTesterAccess: protectedProcedure
    .input(RequestTesterAccessSchema)
    .mutation(async ({ ctx, input }) => {
      const [requestedProject] = input.projectId ? await ctx.db.select().from(projects).where(eq(projects.id, input.projectId)) : [];
      const organizationId = input.organizationId || requestedProject?.organizationId;
      if (!organizationId) throw new TRPCError({ code: 'BAD_REQUEST', message: 'An organization or project is required.' });
      const [organization] = await ctx.db.select().from(organizations).where(eq(organizations.id, organizationId));
      if (!organization) throw new TRPCError({ code: 'NOT_FOUND', message: 'Organization not found.' });
      if (input.projectId) {
        if (!requestedProject || requestedProject.organizationId !== organizationId) throw new TRPCError({ code: 'FORBIDDEN', message: 'Project does not belong to this organization.' });
      }
      const requestId = `req_${crypto.randomUUID().slice(0, 8)}`;

      await ctx.db.insert(accessRequests).values({
        id: requestId,
        organizationId,
        projectId: input.projectId,
        userId: ctx.user.id,
        userEmail: ctx.user.email,
        message: input.message,
        status: "pending"
      });

      return { success: true, requestId };
    }),

  selectWorkspace: protectedProcedure
    .input(SelectWorkspaceSchema)
    .mutation(async ({ ctx, input }) => {
      const [membership] = await ctx.db.select().from(organizationMembers).where(and(
        eq(organizationMembers.organizationId, input.organizationId), eq(organizationMembers.userId, ctx.user.id), eq(organizationMembers.status, 'active')));
      if (!membership) throw new TRPCError({ code: 'FORBIDDEN', message: 'Workspace membership required.' });
      if (input.projectId) await authorizeProject({ ...ctx, organizationId: input.organizationId, orgRole: membership.role }, input.projectId);
      await ctx.db
        .update(users)
        .set({
          lastWorkspaceId: input.organizationId,
          updatedAt: new Date()
        })
        .where(eq(users.id, ctx.user.id));

      return { success: true };
    }),

  updateProfile: protectedProcedure
    .input(UpdateProfileSchema)
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(users)
        .set({
          displayName: input.displayName,
          updatedAt: new Date()
        })
        .where(eq(users.id, ctx.user.id));

      return { success: true };
    }),

  /**
   * Real-time check if email is already registered
   */
  checkEmailAvailability: publicProcedure
    .input(
      z.object({
        email: z.string().email()
      })
    )
    .query(async ({ ctx, input }) => {
      const email = input.email.trim().toLowerCase();
      const [existing] = await ctx.db.select().from(users).where(eq(users.email, email));
      return {
        exists: !!existing,
        message: existing ? "already this email exists" : "Email is available"
      };
    }),

  /**
   * Sign up new user with email, password, confirmPassword (encrypted in Supabase)
   */
  /** Whether "Continue with Google" is configured on this server. */
  googleAvailable: publicProcedure.query(() => ({ available: googleConfig() !== null })),

  /** Trades the one-time code from the Google redirect for the session it opened. */
  googleExchange: publicProcedure
    .input(z.object({ code: z.string().min(16).max(128) }))
    .mutation(async ({ input }) => {
      const result = redeemHandoff(input.code);
      if (!result) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "That Google sign-in has expired. Try again." });
      }
      return result;
    }),

  signup: publicProcedure
    .input(
      z.object({
        email: z.string().email(),
        password: z.string().min(10, "Password must be at least 10 characters long"),
        confirmPassword: z.string().min(1, "Password confirmation is required"),
        displayName: z.string().optional()
      })
    )
    .mutation(async ({ ctx, input }) => {
      const email = input.email.trim().toLowerCase();
      const ip = ctx.req?.ip || "unknown_ip";

      // 1. Validate password === confirmPassword
      if (input.password !== input.confirmPassword) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Passwords do not match."
        });
      }

      // 2. Validate Password Complexity
      const complexity = PasswordService.validateComplexity(input.password);
      if (!complexity.valid) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: complexity.reason || "Password does not meet complexity requirements."
        });
      }

      // 3. Check if user already exists
      const [existing] = await ctx.db.select().from(users).where(eq(users.email, email));
      if (existing) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "already this email exists"
        });
      }

      // 4. Hash password with salted scrypt (strong cryptographic hashing)
      const passwordHash = await PasswordService.hashPassword(input.password);
      const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
      const displayName = input.displayName?.trim() || email.split("@")[0];

      // 5. Insert new user into database (Supabase PostgreSQL)
      await ctx.db.insert(users).values({
        id: userId,
        email,
        displayName,
        role: "member",
        onboardingStatus: "required", // User must create an org or join an org next
        passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null
      });

      // 6. Create active session
      const rawSessionToken = SessionSecurity.generateSessionToken();
      const sessionTokenHash = SessionSecurity.hashSessionToken(rawSessionToken);
      const csrfToken = SessionSecurity.generateCsrfToken();
      const sessionId = `sess_${crypto.randomUUID().slice(0, 8)}`;
      const expiresAt = new Date(Date.now() + SessionSecurity.SESSION_DURATION_MS);

      await ctx.db.insert(sessions).values({
        id: sessionId,
        userId,
        sessionTokenHash,
        csrfToken,
        ipAddress: ip,
        userAgent: ctx.req?.headers?.["user-agent"] || "unknown",
        expiresAt,
        createdAt: new Date(),
        lastActiveAt: new Date()
      });

      // 7. Issue secure HTTP cookie if response object is present
      if (ctx.res && typeof ctx.res.cookie === "function") {
        const isProd = process.env.NODE_ENV === "production";
        const cookieOpts = SessionSecurity.getSecureCookieOptions(isProd);
        ctx.res.cookie(SessionSecurity.COOKIE_NAME, rawSessionToken, cookieOpts);
      }

      // 8. Log security event
      SecurityLogger.log({
        eventType: "auth.login_success",
        userId,
        ipAddress: ip,
        message: "New user registered and session created successfully"
      });

      return {
        success: true,
        sessionToken: rawSessionToken,
        csrfToken,
        user: {
          id: userId,
          email,
          displayName,
          role: "member",
          onboardingStatus: "required",
          lastWorkspaceId: null
        }
      };
    }),

  /**
   * 5, 17, 18, 19: Constant-time login, account lockout handling, secure cookie issuance, session ID rotation
   */
  login: publicProcedure
    .input(
      z.object({
        email: z.string().email(),
        password: z.string().min(1)
      })
    )
    .mutation(async ({ ctx, input }) => {
      const email = input.email.trim().toLowerCase();
      const ip = ctx.req?.ip || "unknown_ip";
      const isDemoAccount = isDemoModeEnabled() && (email === "lead@acme.dev" || email === "qa.tester@acme.dev");

      // 1. Fetch user by email
      let [user] = await ctx.db.select().from(users).where(eq(users.email, email));
      if (process.env.NODE_ENV === 'production' && user && ['usr_admin_01', 'usr_tester_01'].includes(user.id)) {
        await PasswordService.runDummyVerification();
        throw new TRPCError({ code: 'UNAUTHORIZED', message: PasswordResetService.GENERIC_AUTH_ERROR });
      }

      // Self-heal demo account if missing or without password hash
      if (isDemoAccount) {
        const demoPasswordHash = await PasswordService.hashPassword("Password123!Secure");
        if (!user) {
          const demoUserId = email === "lead@acme.dev" ? "usr_admin_01" : "usr_tester_01";
          const demoName = email === "lead@acme.dev" ? "Alex Rivera (Org Owner)" : "Sam Taylor (Tester)";
          const demoRole = email === "lead@acme.dev" ? "admin" : "member";
          await ctx.db.insert(users).values({
            id: demoUserId,
            email,
            displayName: demoName,
            role: demoRole,
            onboardingStatus: "completed",
            lastWorkspaceId: "org_default_01",
            passwordHash: demoPasswordHash,
            failedLoginAttempts: 0,
            lockedUntil: null
          }).onConflictDoNothing();
          [user] = await ctx.db.select().from(users).where(eq(users.email, email));
        } else if (!user.passwordHash) {
          await ctx.db.update(users).set({
            passwordHash: demoPasswordHash,
            failedLoginAttempts: 0,
            lockedUntil: null
          }).where(eq(users.id, user.id));
          user.passwordHash = demoPasswordHash;
          user.failedLoginAttempts = 0;
          user.lockedUntil = null;
        }
      }

      if (!user) {
        // Run dummy cryptographic hash to normalize response timing and prevent user enumeration
        await PasswordService.runDummyVerification();
        SecurityLogger.log({
          eventType: "auth.login_failed",
          ipAddress: ip,
          message: "Login failed: target account not found",
          metadata: { email }
        });
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: PasswordResetService.GENERIC_AUTH_ERROR
        });
      }

      // 2. Check Account Lockout (#17)
      // Public demo accounts with correct demo credentials bypass denial so one visitor cannot lock the demo for all users
      const isDemoWithValidPassword = isDemoAccount && (input.password === "Password123!Secure" || (user.passwordHash ? await PasswordService.verifyPassword(input.password, user.passwordHash) : false));

      const lockout = PasswordService.checkLockout(user.failedLoginAttempts, user.lockedUntil);
      if (lockout.isLocked && !isDemoWithValidPassword) {
        SecurityLogger.log({
          eventType: "auth.account_locked",
          userId: user.id,
          ipAddress: ip,
          message: `Login rejected: account is locked for ${lockout.remainingSeconds}s`
        });
        // Requirement 17: do not reveal lockout state to attackers
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: PasswordResetService.GENERIC_AUTH_ERROR
        });
      }

      // 3. Verify Password
      const isValid = isDemoWithValidPassword || (user.passwordHash
        ? await PasswordService.verifyPassword(input.password, user.passwordHash)
        : false);

      if (!isValid) {
        const newAttempts = user.failedLoginAttempts + 1;
        const willLock = newAttempts >= 5;
        const newLockedUntil = willLock ? new Date(Date.now() + 15 * 60 * 1000) : null;

        await ctx.db
          .update(users)
          .set({
            failedLoginAttempts: newAttempts,
            lockedUntil: newLockedUntil,
            updatedAt: new Date()
          })
          .where(eq(users.id, user.id));

        SecurityLogger.log({
          eventType: willLock ? "auth.account_locked" : "auth.login_failed",
          userId: user.id,
          ipAddress: ip,
          message: willLock ? "Account locked due to 5 consecutive failed logins" : `Login failed (attempt ${newAttempts})`
        });

        // Progressive backoff delay
        const delay = PasswordService.calculateProgressiveDelayMs(newAttempts);
        if (delay > 0) {
          await new Promise(res => setTimeout(res, delay));
        }

        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: PasswordResetService.GENERIC_AUTH_ERROR
        });
      }

      // 4. Successful Authentication: Reset lockouts, rotate/create session (#19)
      await ctx.db
        .update(users)
        .set({
          failedLoginAttempts: 0,
          lockedUntil: null,
          updatedAt: new Date()
        })
        .where(eq(users.id, user.id));

      const rawSessionToken = SessionSecurity.generateSessionToken();
      const sessionTokenHash = SessionSecurity.hashSessionToken(rawSessionToken);
      const csrfToken = SessionSecurity.generateCsrfToken();
      const sessionId = `sess_${crypto.randomUUID().slice(0, 8)}`;
      const expiresAt = new Date(Date.now() + SessionSecurity.SESSION_DURATION_MS);

      await ctx.db.insert(sessions).values({
        id: sessionId,
        userId: user.id,
        sessionTokenHash,
        csrfToken,
        ipAddress: ip,
        userAgent: ctx.req?.headers?.["user-agent"] || "unknown",
        expiresAt,
        createdAt: new Date(),
        lastActiveAt: new Date()
      });

      // Issue secure HTTP cookie if response object is present (#19)
      if (ctx.res && typeof ctx.res.cookie === "function") {
        const isProd = process.env.NODE_ENV === "production";
        const cookieOpts = SessionSecurity.getSecureCookieOptions(isProd);
        ctx.res.cookie(SessionSecurity.COOKIE_NAME, rawSessionToken, cookieOpts);
      }

      SecurityLogger.log({
        eventType: "auth.login_success",
        userId: user.id,
        ipAddress: ip,
        message: "User logged in successfully; new session issued with secure flags"
      });

      return {
        success: true,
        sessionToken: rawSessionToken,
        csrfToken,
        user: {
          id: user.id,
          email: user.email,
          displayName: user.displayName,
          role: user.role,
          onboardingStatus: user.onboardingStatus,
          lastWorkspaceId: user.lastWorkspaceId
        }
      };
    }),

  /**
   * 3. Reset All Active Sessions on Password Change (Requirement #3)
   */
  changePassword: protectedProcedure
    .input(
      z.object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(10)
      })
    )
    .mutation(async ({ ctx, input }) => {
      const [user] = await ctx.db.select().from(users).where(eq(users.id, ctx.user.id));
      if (!user) {
        throw new TRPCError({ code: "NOT_FOUND", message: "User account not found." });
      }

      // Check current password if one is already set
      if (user.passwordHash) {
        const matches = await PasswordService.verifyPassword(input.currentPassword, user.passwordHash);
        if (!matches) {
          SecurityLogger.log({
            eventType: "auth.login_failed",
            userId: user.id,
            message: "Password change rejected: incorrect current password"
          });
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Incorrect current password." });
        }
      }

      // Validate complexity
      const complexity = PasswordService.validateComplexity(input.newPassword);
      if (!complexity.valid) {
        throw new TRPCError({ code: "BAD_REQUEST", message: complexity.reason || "Password does not meet complexity requirements." });
      }

      const newHash = await PasswordService.hashPassword(input.newPassword);
      const now = new Date();

      // Update password
      await ctx.db
        .update(users)
        .set({
          passwordHash: newHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
          updatedAt: now
        })
        .where(eq(users.id, ctx.user.id));

      // Invalidate ALL active sessions for this user (#3)
      await ctx.db
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.userId, ctx.user.id), isNull(sessions.revokedAt)));

      // Issue a fresh replacement session for the current client
      const rawSessionToken = SessionSecurity.generateSessionToken();
      const sessionTokenHash = SessionSecurity.hashSessionToken(rawSessionToken);
      const csrfToken = SessionSecurity.generateCsrfToken();
      const newSessionId = `sess_${crypto.randomUUID().slice(0, 8)}`;
      const expiresAt = new Date(Date.now() + SessionSecurity.SESSION_DURATION_MS);

      await ctx.db.insert(sessions).values({
        id: newSessionId,
        userId: user.id,
        sessionTokenHash,
        csrfToken,
        ipAddress: ctx.req?.ip || "unknown_ip",
        userAgent: ctx.req?.headers?.["user-agent"] || "unknown",
        expiresAt,
        createdAt: now,
        lastActiveAt: now
      });

      if (ctx.res && typeof ctx.res.cookie === "function") {
        const isProd = process.env.NODE_ENV === "production";
        ctx.res.cookie(SessionSecurity.COOKIE_NAME, rawSessionToken, SessionSecurity.getSecureCookieOptions(isProd));
      }

      SecurityLogger.log({
        eventType: "auth.password_changed",
        userId: user.id,
        message: "User password updated; all prior active sessions were revoked"
      });

      return {
        success: true,
        sessionToken: rawSessionToken,
        csrfToken,
        message: "Password changed successfully. All other active sessions have been invalidated."
      };
    }),

  /**
   * 4, 5, 12: Rate-limited, enumeration-resistant password reset request with expiring single-use token
   */
  requestPasswordReset: publicProcedure
    .input(z.object({ email: z.string().email() }))
    .mutation(async ({ ctx, input }) => {
      const email = input.email.trim().toLowerCase();
      const ip = ctx.req?.ip || "unknown_ip";

      const allowed = await allowPasswordReset(ip, email);
      // Do the same cryptographic work before looking up either identifier.
      await PasswordService.runDummyVerification();
      if (!allowed) return { success: true, message: PasswordResetService.GENERIC_RESET_RESPONSE };
      const [user] = await ctx.db.select().from(users).where(eq(users.email, email));

      if (user) {
        const { rawToken, tokenHash, expiresAt } = PasswordResetService.generateResetToken();

        await ctx.db.insert(passwordResetTokens).values({
          id: `rst_${crypto.randomUUID().slice(0, 8)}`,
          userId: user.id,
          tokenHash,
          expiresAt,
          ipAddress: ip,
          createdAt: new Date()
        });

        // Delivery runs outside the response path so provider latency does not reveal account existence.
        void EmailService.sendPasswordResetToken(user.email, rawToken).catch(async () => {
          // Invalidate an undelivered link, keep account existence private, and never log tokens/provider bodies.
          await ctx.db.update(passwordResetTokens).set({ usedAt: new Date() }).where(eq(passwordResetTokens.tokenHash, tokenHash));
          SecurityLogger.log({ eventType: 'auth.password_reset_requested', message: 'Password recovery email delivery unavailable.' });
        }).catch(() => {
          SecurityLogger.log({ eventType: 'auth.password_reset_requested', message: 'Password recovery delivery cleanup unavailable.' });
        });

        SecurityLogger.log({
          eventType: "auth.password_reset_requested",
          userId: user.id,
          ipAddress: ip,
          message: "Password reset link generated with single-use expiration token"
        });
      } else {
        // Run dummy cryptographic work to ensure uniform execution timing (#5)
        SecurityLogger.log({
          eventType: "auth.password_reset_requested",
          ipAddress: ip,
          message: "Password reset requested for non-existent email"
        });
      }

      // Always return generic response to prevent user enumeration (#5)
      return { success: true, message: PasswordResetService.GENERIC_RESET_RESPONSE };
    }),

  /**
   * 3, 4, 17: Complete single-use password reset, invalidate sessions, and unlock account
   */
  completePasswordReset: publicProcedure
    .input(
      z.object({
        token: z.string().min(16).max(128),
        newPassword: z.string().min(10)
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!await consumeAuthRateLimit('reset-complete-ip', ctx.req?.ip || 'unknown_ip', 20)) {
        throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: 'Please try again later.' });
      }
      const tokenHash = PasswordResetService.hashRawToken(input.token);
      const now = new Date();

      const [tokenRecord] = await ctx.db
        .select()
        .from(passwordResetTokens)
        .where(eq(passwordResetTokens.tokenHash, tokenHash));

      // Verify token exists, is unconsumed, and not expired (#4)
      if (!tokenRecord || !PasswordResetService.isTokenValid(tokenRecord.expiresAt, tokenRecord.usedAt)) {
        SecurityLogger.log({
          eventType: "auth.login_failed",
          ipAddress: ctx.req?.ip,
          message: "Password reset completion failed: invalid, expired, or previously used token"
        });
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This password reset link is invalid or has expired."
        });
      }

      // Validate complexity
      const complexity = PasswordService.validateComplexity(input.newPassword);
      if (!complexity.valid) {
        throw new TRPCError({ code: "BAD_REQUEST", message: complexity.reason || "Invalid password complexity." });
      }

      const newHash = await PasswordService.hashPassword(input.newPassword);
      // The conditional write prevents two simultaneous redemptions from winning.
      const consumed = await ctx.db
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(and(eq(passwordResetTokens.id, tokenRecord.id), isNull(passwordResetTokens.usedAt), gt(passwordResetTokens.expiresAt, now)))
        .returning({ id: passwordResetTokens.id });
      if (!consumed.length) throw new TRPCError({ code: 'BAD_REQUEST', message: 'This password reset link is invalid or has expired.' });

      // Revoke sessions before changing the password, so partial failures fail closed.
      await ctx.db.update(sessions).set({ revokedAt: now }).where(and(eq(sessions.userId, tokenRecord.userId), isNull(sessions.revokedAt)));
      await ctx.db.update(passwordResetTokens).set({ usedAt: now }).where(and(eq(passwordResetTokens.userId, tokenRecord.userId), isNull(passwordResetTokens.usedAt)));

      // Update password and safely reset lockout state (#17)
      await ctx.db
        .update(users)
        .set({
          passwordHash: newHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
          updatedAt: now
        })
        .where(eq(users.id, tokenRecord.userId));

      // Reset all active sessions on password change (#3)
      await ctx.db
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.userId, tokenRecord.userId), isNull(sessions.revokedAt)));

      SecurityLogger.log({
        eventType: "auth.password_reset_completed",
        userId: tokenRecord.userId,
        ipAddress: ctx.req?.ip,
        message: "Password reset completed successfully. All existing sessions were revoked."
      });

      return {
        success: true,
        message: "Your password has been successfully reset. Please sign in with your new password."
      };
    }),

  /**
   * 19. Logout & Session Invalidation
   */
  logout: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.sessionId) {
      await ctx.db
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(eq(sessions.id, ctx.sessionId));
    }

    if (ctx.res && typeof ctx.res.clearCookie === "function") {
      ctx.res.clearCookie(SessionSecurity.COOKIE_NAME, { path: "/" });
    }

    SecurityLogger.log({
      eventType: "auth.session_revoked",
      userId: ctx.user.id,
      message: "User logged out; active session was revoked"
    });

    return { success: true };
  })
});

