import { drizzleRepositories, isPostgres, listenForRunUpdates, toRunUpdate, type RunUpdate } from "@proofscale/db";

type Listener = (update: RunUpdate) => void;

function fingerprintOf(update: RunUpdate): string {
  const p = update.progress;
  return [update.status, p?.measuredAt, p?.totalRequests, p?.elapsedSeconds, update.finishedAt].join("|");
}

const ACTIVE = new Set(["queued", "starting", "running", "cancelling"]);
/** Reading interval while there is no LISTEN connection (SQLite, or Postgres unreachable). */
export const FALLBACK_POLL_MS = 500;
/** Safety read while LISTEN works, in case an announcement was missed. */
export const RECONCILE_POLL_MS = 5000;
const RETRY_MAX_MS = 60_000;

/**
 * Fans run changes out to the browsers watching a project.
 *
 * Changes arrive the moment the worker or the API saves them, through a
 * Postgres LISTEN connection. When that is not available it reads the
 * project's runs every half second instead, and while it works it still reads
 * them every few seconds to catch anything missed. Each change is sent once:
 * a fingerprint per run drops repeats from either source.
 *
 * Nothing runs while nobody is watching.
 */
class RunUpdatesHub {
  private listeners = new Map<string, Set<Listener>>();
  private fingerprints = new Map<string, string>();
  private baselined = new Set<string>();
  private stopListening: (() => Promise<void>) | null = null;
  private connecting = false;
  private retryMs = 1000;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  subscribe(projectId: string, listener: Listener): () => void {
    let set = this.listeners.get(projectId);
    if (!set) this.listeners.set(projectId, (set = new Set()));
    set.add(listener);
    this.start();
    return () => {
      set!.delete(listener);
      if (set!.size === 0) {
        this.listeners.delete(projectId);
        this.baselined.delete(projectId);
      }
      if (this.listeners.size === 0) void this.stop();
    };
  }

  /** Sends a change to the project's watchers unless it was already sent. */
  publish(update: RunUpdate): void {
    const fingerprint = fingerprintOf(update);
    if (this.fingerprints.get(update.id) === fingerprint) return;
    this.fingerprints.set(update.id, fingerprint);
    for (const listener of this.listeners.get(update.projectId) ?? []) {
      try {
        listener(update);
      } catch {}
    }
  }

  private start() {
    if (!this.pollTimer) this.schedulePoll(0);
    if (isPostgres && !this.stopListening && !this.connecting && !this.retryTimer) void this.connect();
  }

  private async connect() {
    this.connecting = true;
    try {
      this.stopListening = await listenForRunUpdates(
        update => this.publish(update),
        error => {
          console.warn("Run updates: listener lost, reading on a timer until it reconnects:", error.message);
          this.stopListening = null;
          this.scheduleReconnect();
        }
      );
      this.retryMs = 1000;
      if (this.listeners.size === 0) await this.stop();
    } catch (error: any) {
      console.warn("Run updates: LISTEN unavailable, reading on a timer instead:", error?.message);
      this.scheduleReconnect();
    } finally {
      this.connecting = false;
    }
  }

  private scheduleReconnect() {
    if (this.retryTimer || this.listeners.size === 0) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.listeners.size > 0) void this.connect();
    }, this.retryMs);
    this.retryMs = Math.min(this.retryMs * 2, RETRY_MAX_MS);
  }

  private schedulePoll(delay: number) {
    this.pollTimer = setTimeout(() => void this.poll(), delay);
  }

  private async poll() {
    for (const projectId of [...this.listeners.keys()]) {
      try {
        const runs = await drizzleRepositories.testRuns.listByProject(projectId, 20);
        const first = !this.baselined.has(projectId);
        this.baselined.add(projectId);
        for (const run of runs) {
          const update = toRunUpdate({ ...run, projectId });
          // On the first read, settled runs are only remembered: the browser already has them.
          if (first && !ACTIVE.has(run.status)) {
            this.fingerprints.set(update.id, fingerprintOf(update));
            continue;
          }
          this.publish(update);
        }
      } catch (error: any) {
        console.warn(`Run updates: reading runs for ${projectId} failed:`, error?.message);
      }
    }
    if (this.listeners.size === 0) {
      this.pollTimer = null;
      return;
    }
    this.schedulePoll(this.stopListening ? RECONCILE_POLL_MS : FALLBACK_POLL_MS);
  }

  private async stop() {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.pollTimer = null;
    this.retryTimer = null;
    this.fingerprints.clear();
    this.baselined.clear();
    const stop = this.stopListening;
    this.stopListening = null;
    if (stop) await stop();
  }
}

export const runUpdatesHub = new RunUpdatesHub();
