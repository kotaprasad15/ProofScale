import type { TestRun } from "@proofscale/shared";
import { pgPool, isPostgres, sessionDatabaseUrl } from "./client.js";

/** Postgres channel the worker and API announce run changes on. */
export const RUN_UPDATES_CHANNEL = "ratecap_run_updates";

/** The part of a run that changes while it executes; small enough for NOTIFY's 8 kB limit. */
export interface RunUpdate {
  id: string;
  projectId: string;
  testPlanId: string;
  status: TestRun["status"];
  progress: TestRun["progress"];
  startedAt: string | null;
  finishedAt: string | null;
  failureReason: string | null;
}

export function toRunUpdate(run: TestRun): RunUpdate {
  return {
    id: run.id,
    projectId: run.projectId,
    testPlanId: run.testPlanId,
    status: run.status,
    progress: run.progress,
    startedAt: run.startedAt ?? null,
    finishedAt: run.finishedAt ?? null,
    failureReason: run.failureReason ?? null
  };
}

/**
 * Tells every listening API process that a run changed. Postgres only: with
 * SQLite (local development and tests) the API falls back to reading the
 * database on a short timer. Never throws; a missed announcement is caught
 * by that timer.
 */
export async function publishRunUpdate(run: TestRun): Promise<void> {
  if (!isPostgres || !pgPool || !run.projectId) return;
  try {
    await pgPool.query("select pg_notify($1, $2)", [RUN_UPDATES_CHANNEL, JSON.stringify(toRunUpdate(run))]);
  } catch {
    // Non-fatal: the fallback timer picks the change up.
  }
}

/**
 * Opens a dedicated session connection and LISTENs for run announcements.
 * Resolves to a stop function once listening, or rejects if Postgres is not
 * in use or the connection cannot LISTEN. `onLost` fires if the connection
 * drops later, so the caller can fall back and retry.
 */
export async function listenForRunUpdates(onUpdate: (update: RunUpdate) => void, onLost: (error: Error) => void): Promise<() => Promise<void>> {
  if (!isPostgres) throw new Error("Run announcements need Postgres.");
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: sessionDatabaseUrl(), ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 10_000 });
  let stopped = false;
  client.on("notification", message => {
    if (message.channel !== RUN_UPDATES_CHANNEL || !message.payload) return;
    try {
      onUpdate(JSON.parse(message.payload) as RunUpdate);
    } catch {}
  });
  client.on("error", error => {
    if (stopped) return;
    stopped = true;
    client.end().catch(() => {});
    onLost(error);
  });
  await client.connect();
  await client.query(`LISTEN ${RUN_UPDATES_CHANNEL}`);
  return async () => {
    stopped = true;
    await client.end().catch(() => {});
  };
}
