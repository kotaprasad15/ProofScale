import type Database from "better-sqlite3";
import { sqliteDb } from "./client.js";
import { PasswordService, isDemoModeEnabled } from "@proofscale/shared";

export function runMigrations(customDb?: Database.Database | null) {
  const targetDb = customDb || sqliteDb;
  if (!targetDb) {
    return;
  }
  console.log("⚡ Running automatic database table initialization...");

  targetDb.exec(`
    CREATE TABLE IF NOT EXISTS auth_rate_limits (
      key TEXT PRIMARY KEY, window_started_at INTEGER NOT NULL, count INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_window ON auth_rate_limits(window_started_at);
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT,
      role TEXT NOT NULL DEFAULT 'member',
      onboarding_status TEXT NOT NULL DEFAULT 'completed',
      last_workspace_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL DEFAULT 'default-org',
      owner_id TEXT NOT NULL DEFAULT 'usr_admin_01',
      owner_user_id TEXT NOT NULL DEFAULT 'usr_admin_01',
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS organization_members (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      user_email TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      status TEXT NOT NULL DEFAULT 'active',
      invited_by_user_id TEXT,
      joined_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      owner_user_id TEXT,
      name TEXT NOT NULL,
      description TEXT,
      environment TEXT NOT NULL DEFAULT 'staging',
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS project_members (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'tester',
      status TEXT NOT NULL DEFAULT 'active',
      invited_by_user_id TEXT,
      joined_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invitations (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      project_id TEXT,
      email TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      token_hash TEXT NOT NULL UNIQUE,
      invited_by_user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      accepted_at INTEGER,
      revoked_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS access_requests (
      id TEXT PRIMARY KEY,
      organization_id TEXT,
      project_id TEXT,
      user_id TEXT NOT NULL,
      user_email TEXT NOT NULL,
      message TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by_user_id TEXT,
      reviewed_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT NOT NULL,
      organization_id TEXT,
      project_id TEXT,
      action TEXT NOT NULL,
      subject TEXT NOT NULL,
      metadata_json TEXT,
      ip_address TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS targets (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      base_url TEXT NOT NULL,
      health_url TEXT,
      environment TEXT NOT NULL DEFAULT 'staging',
      authorization_status TEXT NOT NULL DEFAULT 'verified',
      allowed_host TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS test_plans (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      profile TEXT NOT NULL DEFAULT 'smoke',
      scenarios_json TEXT NOT NULL,
      load_profile_json TEXT NOT NULL,
      thresholds_json TEXT NOT NULL,
      safety_limits_json TEXT,
      scoring_version TEXT NOT NULL DEFAULT 'mvp-1',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS test_runs (
      id TEXT PRIMARY KEY,
      -- NOTE: physical column names must match the Drizzle schema exactly
      -- (testRuns.ts uses camelCase planId/targetId, unlike every other
      -- table); inserts go through the schema mapping.
      planId TEXT NOT NULL REFERENCES test_plans(id) ON DELETE CASCADE,
      targetId TEXT NOT NULL REFERENCES targets(id) ON DELETE CASCADE,
      target_version_label TEXT NOT NULL DEFAULT 'v1.0.0',
      status TEXT NOT NULL DEFAULT 'queued',
      score INTEGER,
      confidence TEXT,
      readiness_label TEXT,
      score_breakdown_json TEXT,
      summary_metrics_json TEXT,
      error_message TEXT,
      region TEXT NOT NULL DEFAULT 'local-us-east',
      lease_worker_id TEXT,
      lease_expires_at INTEGER,
      lease_heartbeat_at INTEGER,
      started_at INTEGER,
      finished_at INTEGER,
      requested_by_user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS run_events (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      message TEXT NOT NULL,
      metadata_json TEXT,
      -- Schema source of truth (runEvents.ts) has a timestamp column, not
      -- created_at.
      timestamp INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS findings (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
      severity TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      evidence TEXT NOT NULL,
      recommendation TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS artifacts (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'raw_runner_output',
      object_key TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      checksum TEXT NOT NULL,
      retention_until INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS report_shares (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      created_by_user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      session_token_hash TEXT NOT NULL UNIQUE,
      csrf_token TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      expires_at INTEGER NOT NULL,
      revoked_at INTEGER,
      created_at INTEGER NOT NULL,
      last_active_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      ip_address TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS processed_webhooks (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL UNIQUE,
      provider TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      processed_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_usage_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      tokens_used INTEGER NOT NULL DEFAULT 0,
      requests_count INTEGER NOT NULL DEFAULT 1,
      window_start INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_preferences (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      event_category TEXT NOT NULL,
      in_app_enabled INTEGER NOT NULL DEFAULT 1,
      push_enabled INTEGER NOT NULL DEFAULT 1,
      email_enabled INTEGER NOT NULL DEFAULT 0,
      run_result_filter TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL,
      p256dh_key TEXT NOT NULL,
      auth_key TEXT NOT NULL,
      user_agent TEXT,
      created_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL,
      is_valid INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info',
      link_url TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_deliveries (
      id TEXT PRIMARY KEY,
      notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
      channel TEXT NOT NULL,
      status TEXT NOT NULL,
      error_detail TEXT,
      attempted_at INTEGER NOT NULL
    );
  `);

  // Column backfill/alter migrations for existing SQLite records
  try { targetDb.exec("ALTER TABLE users ADD COLUMN password_hash TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE users ADD COLUMN failed_login_attempts INTEGER NOT NULL DEFAULT 0;"); } catch {}
  try { targetDb.exec("ALTER TABLE users ADD COLUMN locked_until INTEGER;"); } catch {}
  try { targetDb.exec("ALTER TABLE organizations ADD COLUMN slug TEXT NOT NULL DEFAULT 'default-org';"); } catch {}
  try { targetDb.exec("ALTER TABLE organizations ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'usr_admin_01';"); } catch {}
  try { targetDb.exec("ALTER TABLE organizations ADD COLUMN owner_user_id TEXT NOT NULL DEFAULT 'usr_admin_01';"); } catch {}
  try { targetDb.exec("ALTER TABLE organizations ADD COLUMN status TEXT NOT NULL DEFAULT 'active';"); } catch {}
  try { targetDb.exec("ALTER TABLE organization_members ADD COLUMN status TEXT NOT NULL DEFAULT 'active';"); } catch {}
  try { targetDb.exec("ALTER TABLE organization_members ADD COLUMN invited_by_user_id TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE organization_members ADD COLUMN joined_at INTEGER;"); } catch {}
  try { targetDb.exec("ALTER TABLE projects ADD COLUMN owner_user_id TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE projects ADD COLUMN status TEXT NOT NULL DEFAULT 'active';"); } catch {}
  try { targetDb.exec("ALTER TABLE targets ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_plans ADD COLUMN safety_limits_json TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_plans ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;"); } catch {}
  // Server-side execution (v2) columns
  try { targetDb.exec("ALTER TABLE test_plans ADD COLUMN spec_json TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_plans ADD COLUMN plan_status TEXT NOT NULL DEFAULT 'draft';"); } catch {}
  try { targetDb.exec("ALTER TABLE test_plans ADD COLUMN plan_environment TEXT NOT NULL DEFAULT 'staging';"); } catch {}
  try { targetDb.exec("ALTER TABLE test_plans ADD COLUMN target_base_url TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_plans ADD COLUMN approved_by TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_plans ADD COLUMN approved_at INTEGER;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_plans ADD COLUMN spec_version INTEGER NOT NULL DEFAULT 0;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_plans ADD COLUMN created_by TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN envelope_json TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN result_json TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN progress_json TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN cancel_reason TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN run_kind TEXT NOT NULL DEFAULT 'k6';"); } catch {}
  // Columns the PG hardening migration adds; keep fresh SQLite DBs aligned
  // (older DBs get them via the same try/catch no-op path).
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN worker_id TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN lease_owner TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN worker_profile TEXT DEFAULT 'standard-runner-1';"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN policy_snapshot_json TEXT;"); } catch {}
  // Legacy SQLite DBs created before the schema/DDL alignment: repair the
  // camelCase column mismatch and the missing run_events.timestamp. Each
  // statement no-ops (throws + is swallowed) when inapplicable.
  try { targetDb.exec("ALTER TABLE test_runs RENAME COLUMN plan_id TO planId;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs RENAME COLUMN target_id TO targetId;"); } catch {}
  try { targetDb.exec("ALTER TABLE run_events ADD COLUMN timestamp INTEGER;"); } catch {}
  try { targetDb.exec("UPDATE run_events SET timestamp = created_at WHERE timestamp IS NULL"); } catch {}
  // Phase 3: trigger metadata on runs
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN trigger_source TEXT NOT NULL DEFAULT 'manual';"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN schedule_id TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN schedule_name TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN scheduled_for INTEGER;"); } catch {}
  try { targetDb.exec("ALTER TABLE test_runs ADD COLUMN actual_started_at INTEGER;"); } catch {}

  // Phase 3: durable schedules
  targetDb.exec(`
    CREATE TABLE IF NOT EXISTS assessment_schedules (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      test_plan_id TEXT NOT NULL REFERENCES test_plans(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      schedule_type TEXT NOT NULL,
      run_at INTEGER,
      cron_expression TEXT,
      timezone TEXT NOT NULL DEFAULT 'UTC',
      next_run_at INTEGER,
      last_run_at INTEGER,
      last_run_id TEXT,
      last_run_status TEXT,
      last_error TEXT,
      max_runs INTEGER,
      run_count INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      paused_by TEXT,
      paused_at INTEGER,
      cancelled_by TEXT,
      cancelled_at INTEGER,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE INDEX IF NOT EXISTS idx_schedules_status_next_run ON assessment_schedules(status, next_run_at);
    CREATE INDEX IF NOT EXISTS idx_schedules_org_project ON assessment_schedules(organization_id, project_id);
    CREATE INDEX IF NOT EXISTS idx_schedules_test_plan ON assessment_schedules(test_plan_id);

    CREATE TABLE IF NOT EXISTS schedule_executions (
      id TEXT PRIMARY KEY,
      schedule_id TEXT NOT NULL REFERENCES assessment_schedules(id) ON DELETE CASCADE,
      organization_id TEXT NOT NULL,
      project_id TEXT NOT NULL,
      test_plan_id TEXT NOT NULL,
      run_id TEXT,
      occurrence_key TEXT NOT NULL,
      scheduled_for INTEGER NOT NULL,
      claimed_at INTEGER,
      started_at INTEGER,
      completed_at INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      failure_code TEXT,
      failure_message TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_executions_occurrence_key ON schedule_executions(occurrence_key);
    CREATE INDEX IF NOT EXISTS idx_executions_schedule ON schedule_executions(schedule_id);
    CREATE INDEX IF NOT EXISTS idx_executions_run ON schedule_executions(run_id);
    CREATE INDEX IF NOT EXISTS idx_executions_status ON schedule_executions(status);

    CREATE TABLE IF NOT EXISTS scheduler_state (
      id TEXT PRIMARY KEY,
      last_heartbeat_at INTEGER,
      last_tick_at INTEGER,
      last_tick_error TEXT,
      running_instance TEXT,
      claim_lease_until INTEGER,
      updated_at INTEGER NOT NULL
    );
  `);

  // Phase 3: notification rules + notification provenance/idempotency
  targetDb.exec(`
    CREATE TABLE IF NOT EXISTS notification_rules (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      project_id TEXT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      minimum_severity TEXT NOT NULL DEFAULT 'info',
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_rules_identity ON notification_rules(user_id, organization_id, project_id, event_type);
    CREATE INDEX IF NOT EXISTS idx_notification_rules_lookup ON notification_rules(organization_id, event_type, enabled);
  `);

  try { targetDb.exec("ALTER TABLE notifications ADD COLUMN project_id TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE notifications ADD COLUMN run_id TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE notifications ADD COLUMN schedule_id TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE notifications ADD COLUMN dedup_key TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE notifications ADD COLUMN metadata_json TEXT;"); } catch {}
  try { targetDb.exec("ALTER TABLE notifications ADD COLUMN read_at INTEGER;"); } catch {}
  // Unique dedup index. Must NOT be partial: ON CONFLICT (dedup_key) inference
  // only matches a FULL unique index (both SQLite and PG). Legacy NULL-key rows
  // remain fine — NULLs are distinct in unique indexes.
  try {
    const partial = targetDb
      .prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_notifications_dedup_key' AND sql LIKE '%WHERE%'")
      .get();
    if (partial) targetDb.exec("DROP INDEX idx_notifications_dedup_key;");
  } catch {}
  try {
    targetDb.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedup_key ON notifications(dedup_key);");
  } catch {}
  try { targetDb.exec("CREATE INDEX IF NOT EXISTS idx_notifications_inbox ON notifications(user_id, org_id, is_read);"); } catch {}
  try { targetDb.exec("CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at);"); } catch {}


  // Auto-seed default baseline workspace if no users exist
  try {
    const userCount = targetDb.prepare("SELECT count(*) as count FROM users").get() as { count: number };
    if (isDemoModeEnabled() && (!userCount || userCount.count === 0)) {
      const defaultOrgId = "org_default_01";
      const defaultUserId = "usr_admin_01";
      const defaultTesterId = "usr_tester_01";
      const defaultProjectId = "proj_demo_01";
      const defaultTargetId = "target_fixture_01";
      const defaultPlanId = "plan_smoke_01";
      const now = Date.now();
      const demoPasswordHash = PasswordService.hashPasswordSync("Password123!Secure");

      targetDb.prepare(`
        INSERT OR IGNORE INTO users (id, email, display_name, role, onboarding_status, last_workspace_id, password_hash, failed_login_attempts, locked_until, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)
      `).run(defaultUserId, "lead@acme.dev", "Alex Rivera (Org Owner)", "admin", "completed", defaultOrgId, demoPasswordHash, now, now);

      targetDb.prepare(`
        INSERT OR IGNORE INTO users (id, email, display_name, role, onboarding_status, last_workspace_id, password_hash, failed_login_attempts, locked_until, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)
      `).run(defaultTesterId, "qa.tester@acme.dev", "Sam Taylor (Tester)", "member", "completed", defaultOrgId, demoPasswordHash, now, now);

      // Ensure demo accounts always have valid password hash
      targetDb.prepare(`
        UPDATE users 
        SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL 
        WHERE email IN ('lead@acme.dev', 'qa.tester@acme.dev')
      `).run(demoPasswordHash);

      targetDb.prepare(`
        INSERT OR IGNORE INTO organizations (id, name, slug, owner_user_id, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(defaultOrgId, "Acme Engineering Corp", "acme-engineering", defaultUserId, "active", now, now);

      targetDb.prepare(`
        INSERT OR IGNORE INTO organization_members (id, organization_id, user_id, user_email, role, status, invited_by_user_id, joined_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run("mem_admin_01", defaultOrgId, defaultUserId, "lead@acme.dev", "owner", "active", null, now, now);

      targetDb.prepare(`
        INSERT OR IGNORE INTO organization_members (id, organization_id, user_id, user_email, role, status, invited_by_user_id, joined_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run("mem_tester_01", defaultOrgId, defaultTesterId, "qa.tester@acme.dev", "tester", "active", null, now, now);

      targetDb.prepare(`
        INSERT OR IGNORE INTO projects (id, organization_id, owner_user_id, name, description, environment, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(defaultProjectId, defaultOrgId, defaultUserId, "Payment Gateway API", "Production readiness load validation for Checkout API v2", "staging", "active", now, now);

      targetDb.prepare(`
        INSERT OR IGNORE INTO project_members (id, project_id, user_id, role, status, invited_by_user_id, joined_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run("pmem_admin_01", defaultProjectId, defaultUserId, "owner", "active", null, now, now);

      targetDb.prepare(`
        INSERT OR IGNORE INTO project_members (id, project_id, user_id, role, status, invited_by_user_id, joined_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run("pmem_tester_01", defaultProjectId, defaultTesterId, "tester", "active", null, now, now);

      targetDb.prepare(`
        INSERT OR IGNORE INTO targets (id, project_id, base_url, health_url, environment, authorization_status, allowed_host, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(defaultTargetId, defaultProjectId, "http://localhost:4000", "http://localhost:4000/health", "staging", "verified", "localhost:4000", now);

      console.log("🌱 Auto-seeded initial default workspace and admin users.");
    }
  } catch (seedErr: any) {
    console.warn("⚠️ Auto-seed note:", seedErr.message);
  }

  console.log("✅ Database tables verified and initialized successfully.");
}

if (process.argv[1]?.includes("migrate")) {
  runMigrations();
}
