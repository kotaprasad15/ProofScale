import { demoQuery, executionRuns, plan } from './fixtures';
import type { DemoRole } from './session';

export const DEMO_READ_ONLY = 'This is a read-only demo. Sign in to your own workspace to make changes or run a real test.';
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

/** Never forwards requests or credentials. Unknown operations fail closed. */
export async function demoFetch(input: RequestInfo | URL, options: RequestInit, role: DemoRole): Promise<Response> {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, 'http://demo.invalid');
  const method = (options.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
  if (url.pathname.startsWith('/trpc/')) {
    const paths = decodeURIComponent(url.pathname.slice(6)).split(',');
    let inputs: Record<string, any> = {};
    try { inputs = JSON.parse(method === 'GET' ? url.searchParams.get('input') || '{}' : String(options.body || '{}')); } catch { /* Return the same read-only error. */ }
    const responses = paths.map((path, index) => {
      try {
        if (method !== 'GET') throw new Error(DEMO_READ_ONLY);
        return { result: { data: demoQuery(path, (url.searchParams.has('batch') ? inputs[index] : inputs) || {}, role) } };
      } catch {
        return { error: { message: DEMO_READ_ONLY, code: -32003, data: { code: 'FORBIDDEN', httpStatus: 403, path } } };
      }
    });
    return json(url.searchParams.has('batch') ? responses : responses[0]);
  }
  if (url.pathname === '/api/presence/heartbeat') return json({ success: true });
  if (url.pathname === '/api/notifications/stream') {
    const stream = new ReadableStream({ start(controller) {
      const close = () => { try { controller.close(); } catch { /* Already closed. */ } };
      if (options.signal?.aborted) close(); else options.signal?.addEventListener('abort', close, { once: true });
    } });
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } });
  }
  if (method !== 'GET') return json({ error: DEMO_READ_ONLY }, 403);
  if (/\/api\/projects\/[^/]+\/test-plans$/.test(url.pathname)) return json({ plans: [plan] });
  if (/\/api\/projects\/[^/]+\/test-runs$/.test(url.pathname)) return json({ runs: executionRuns });
  if (url.pathname === `/api/test-plans/${plan.id}`) return json({ plan });
  const run = executionRuns.find(item => url.pathname === `/api/test-runs/${item.id}`);
  if (run) return json({ ...run, runId: run.id });
  return json({ error: DEMO_READ_ONLY }, 403);
}
