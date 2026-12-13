import type { NextFunction, Request, Response, Router, Express } from "express";

type Handler = (req: Request, res: Response, next: NextFunction) => unknown;
const METHODS = ["get", "post", "put", "patch", "delete", "all", "use"] as const;

/**
 * Express 4 does not catch a rejected promise from an async handler: it
 * becomes an unhandled rejection and Node stops the whole API process, so
 * one failing query took every user offline ("Failed to fetch") until the
 * host restarted it. This forwards those rejections to `next(err)`, where the
 * app's error handlers answer that one request with a 500.
 *
 * Call it right after creating the app or router, before adding routes.
 */
export function forwardAsyncErrors<T extends Router | Express>(target: T): T {
  for (const method of METHODS) {
    const original = (target as any)[method].bind(target);
    (target as any)[method] = (...args: unknown[]) => original(...args.map(wrap));
  }
  return target;
}

function wrap(arg: unknown): unknown {
  if (Array.isArray(arg)) return arg.map(wrap);
  // Error handlers (four parameters) and non-functions such as paths pass through unchanged.
  if (typeof arg !== "function" || arg.length === 4 || isRouter(arg)) return arg;
  const handler = arg as Handler;
  return function forwarded(req: Request, res: Response, next: NextFunction) {
    try {
      const result = handler(req, res, next);
      if (result && typeof (result as Promise<unknown>).catch === "function") (result as Promise<unknown>).catch(next);
    } catch (error) {
      next(error);
    }
  };
}

function isRouter(fn: Function): boolean {
  // Routers and sub-apps are functions too; they already route their own errors.
  return typeof (fn as any).handle === "function" || typeof (fn as any).stack !== "undefined";
}

/** Last error handler: logs the failure and answers with JSON instead of crashing or leaking a stack trace. */
export function jsonErrorHandler(err: any, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(err);
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) console.error(`Unhandled error on ${req.method} ${req.path}:`, err);
  res.status(status).json({ error: status >= 500 ? "Something went wrong on our side. Please try again." : err?.message || "Request failed." });
}
