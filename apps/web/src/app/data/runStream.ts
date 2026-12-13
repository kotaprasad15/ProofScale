import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { getDemoRole } from '../../demo/session';
import { authenticatedFetch } from '../../utils/session';
import { applyRunUpdate, parseEventStream, type RunUpdate } from './runUpdates';

const apiBase = import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace(/\/$/, '') : '';
const MAX_BUFFER = 1_048_576;

/* Whether the live stream is open, per project, so polling can slow down while it is. */
const connected = new Set<string>();
const subscribers = new Set<() => void>();
function setConnected(projectId: string, open: boolean) {
  if (open === connected.has(projectId)) return;
  if (open) connected.add(projectId); else connected.delete(projectId);
  subscribers.forEach(notify => notify());
}
function subscribe(notify: () => void) {
  subscribers.add(notify);
  return () => { subscribers.delete(notify); };
}

export function useRunStreamConnected(projectId: string) {
  return useSyncExternalStore(subscribe, () => connected.has(projectId), () => false);
}

/**
 * Keeps one live connection per project open while the workspace is shown,
 * so run progress arrives the moment the worker records it. Reconnects after
 * a drop; while it is down, the run list goes back to polling.
 */
export function useRunStream(projectId: string) {
  const client = useQueryClient();

  useEffect(() => {
    if (!projectId || getDemoRole()) return;
    const controller = new AbortController();
    let disposed = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let delay = 1000;

    const connect = async () => {
      try {
        const response = await authenticatedFetch(
          `${apiBase}/api/projects/${encodeURIComponent(projectId)}/test-runs/stream`,
          { signal: controller.signal, headers: { Accept: 'text/event-stream' } },
        );
        if (response.status === 401 || response.status === 403 || response.status === 404) return;
        if (!response.ok || !response.body) throw new Error('Run stream unavailable.');
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        try {
          while (!disposed) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            if (buffer.length > MAX_BUFFER) throw new Error('Run stream frame too large.');
            const parsed = parseEventStream(buffer);
            buffer = parsed.rest;
            for (const { event, data } of parsed.events) {
              if (event === 'ready') {
                delay = 1000;
                setConnected(projectId, true);
                // Catch up on anything that changed while disconnected.
                void client.invalidateQueries({ queryKey: ['exec-runs', projectId] });
              } else if (event === 'run') {
                try { applyRunUpdate(client, projectId, JSON.parse(data) as RunUpdate); } catch { /* Skip a malformed frame. */ }
              }
            }
          }
        } finally {
          await reader.cancel().catch(() => {});
          reader.releaseLock();
        }
      } catch { /* Reconnect below while the workspace is still open. */ }
      setConnected(projectId, false);
      if (disposed) return;
      retry = setTimeout(() => { void connect(); }, delay);
      delay = Math.min(delay * 2, 30_000);
    };
    void connect();

    return () => {
      disposed = true;
      controller.abort();
      if (retry) clearTimeout(retry);
      setConnected(projectId, false);
    };
  }, [projectId, client]);
}
