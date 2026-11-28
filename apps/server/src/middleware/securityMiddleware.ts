import type { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { SessionSecurity, SecurityLogger } from '@proofscale/shared';
import { headerValue, parseCookies, resolveSession } from '../services/sessionService.js';
export { parseCookies } from '../services/sessionService.js';

export function hstsSecurityHeaders(req: Request, res: Response, next: NextFunction) {
  if (req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.HSTS_ENABLED === 'true' || process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  next();
}

export function allowedOrigins(): Set<string> {
  const defaults = process.env.NODE_ENV === 'production' ? [] : [
    'http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173', 'http://127.0.0.1:3000'
  ];
  const origins = process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',').map(x => x.trim()).filter(Boolean) : defaults;
  if (process.env.VITE_APP_URL) origins.push(new URL(process.env.VITE_APP_URL).origin);
  return new Set(origins.map(origin => {
    const url = new URL(origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.origin !== origin.replace(/\/$/, '') ||
      (process.env.NODE_ENV === 'production' && url.protocol !== 'https:')) {
      throw new Error('ALLOWED_ORIGINS must contain exact origins (HTTPS in production).');
    }
    return url.origin;
  }));
}

export function configureCorsOrigins() {
  const origins = allowedOrigins();
  return cors({
    origin: (origin, callback) => callback(null, !origin || origins.has(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-csrf-token', 'x-organization-id', 'x-project-id',
      'x-file-name', 'stripe-signature', 'x-webhook-signature', 'x-trpc-source', 'trpc-accept']
  });
}

export function preventSensitiveFileExposure(req: Request, res: Response, next: NextFunction) {
  let urlPath: string;
  try { urlPath = decodeURIComponent(req.path).toLowerCase(); } catch { return res.status(400).json({ error: 'Invalid URL.' }); }
  if (/(^|\/)\.[a-z0-9_-]/i.test(urlPath) ||
    /\.(env|ts|tsx|map|bak|sql|sqlite|sqlite-wal|sqlite-shm|log|sh|bash|key|pem|cert)$/i.test(urlPath) ||
    urlPath.includes('node_modules') || urlPath.includes('.git')) {
    return res.status(403).json({ error: 'Access denied to restricted system resource.' });
  }
  next();
}

/** Cookie mutations require the active session's CSRF token; explicit bearer auth does not. */
export async function verifyCsrfProtection(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase()) || req.path === '/api/webhooks/payment') return next();
  try {
    const origin = headerValue(req.headers.origin);
    if (origin && !allowedOrigins().has(origin)) return res.status(403).json({ error: 'Origin is not allowed.' });
    if (req.headers.authorization) {
      // Explicit bearer credentials never fall back to cookies in resolveSession.
      // Protected handlers validate them; public sign-in must work with an expired token.
      if (!/^Bearer\s+\S+$/i.test(headerValue(req.headers.authorization) || '')) return res.status(401).json({ error: 'Authentication required.' });
      return next();
    }
    if (parseCookies(headerValue(req.headers.cookie))[SessionSecurity.COOKIE_NAME]) {
      const provided = headerValue(req.headers[SessionSecurity.CSRF_HEADER_NAME]);
      if (!provided) return res.status(403).json({ error: 'Forbidden: Missing CSRF token.' });
      const authenticated = await resolveSession(req);
      if (!authenticated || !SessionSecurity.verifyCsrfToken(provided, authenticated.session.csrfToken)) {
        SecurityLogger.log({ eventType: 'auth.permission_denied', ipAddress: req.ip, message: 'CSRF verification rejected.' });
        return res.status(403).json({ error: 'Forbidden: Invalid CSRF token.' });
      }
    }
    next();
  } catch (error) { next(error); }
}
