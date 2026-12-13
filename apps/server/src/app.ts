import express from "express";
import * as trpcExpress from "@trpc/server/adapters/express";
import { appRouter } from "./routers/index.js";
import { createContext } from "./context.js";
import {
  hstsSecurityHeaders,
  configureCorsOrigins,
  preventSensitiveFileExposure,
  verifyCsrfProtection,
  parseCookies
} from "./middleware/securityMiddleware.js";
import {
  PaymentWebhookValidator,
  UploadValidator,
  SecurityLogger,
  SessionSecurity
} from "@proofscale/shared";
import { db, processedWebhooks, sessions } from "@proofscale/db";
import { eq } from "drizzle-orm";
import crypto from "node:crypto";
import { RealtimeNotificationManager } from "./services/notifications/RealtimeNotificationManager.js";
import { PresenceService } from "./services/presence/PresenceService.js";
import { createTestExecutionRouter } from "./routes/testExecution.js";
import { resolveSession } from './services/sessionService.js';
import { createGoogleAuthRouter } from "./services/googleAuth.js";
import { forwardAsyncErrors, jsonErrorHandler } from "./middleware/asyncErrors.js";

export function createApp() {
  const app = forwardAsyncErrors(express());
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS || '0');
  if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 5) throw new Error('TRUST_PROXY_HOPS must be an integer from 0 to 5.');
  if (proxyHops) app.set('trust proxy', proxyHops);

  // 1. HSTS and Defense-in-Depth Security Headers (#1)
  app.use(hstsSecurityHeaders);

  // 14. Locked-Down CORS to exact origins (#14)
  app.use(configureCorsOrigins());

  // 15. Disable directory listing & block sensitive file access (#15)
  app.use(preventSensitiveFileExposure);

  // 2. CSRF token verification middleware on mutating requests (#2)
  app.use(verifyCsrfProtection);

  // 7 & 11. Payment Webhook with raw 256KB body parsing (#7, #11)
  app.post(
    "/api/webhooks/payment",
    express.raw({ type: "application/json", limit: "256kb" }),
    async (req, res) => {
      const sigRaw = req.headers["stripe-signature"] || req.headers["x-webhook-signature"];
      const signatureHeader = Array.isArray(sigRaw) ? sigRaw[0] : sigRaw;
      const webhookSecret = process.env.PAYMENT_WEBHOOK_SECRET;
      if (!webhookSecret) return res.status(503).json({ error: 'Payment webhooks are not configured.' });



      const rawBody = req.body;
      const validation = PaymentWebhookValidator.verifyWebhook(
        rawBody,
        signatureHeader,
        webhookSecret
      );

      if (!validation.valid) {
        SecurityLogger.log({
          eventType: validation.error?.includes("replay") ? "webhook.replay_rejected" : "webhook.signature_failed",
          ipAddress: req.ip,
          message: `Payment webhook verification failed: ${validation.error}`
        });
        return res.status(400).json({ error: validation.error });
      }

      const eventId = validation.eventId!;
      const payloadHash = crypto
        .createHash("sha256")
        .update(typeof rawBody === "string" ? rawBody : rawBody.toString("utf8"))
        .digest("hex");

      // Idempotency check: Reject duplicate / replayed events
      try {
        const [existing] = await db
          .select()
          .from(processedWebhooks)
          .where(eq(processedWebhooks.eventId, eventId));

        if (existing) {
          SecurityLogger.log({
            eventType: "webhook.processed",
            ipAddress: req.ip,
            message: `Webhook event '${eventId}' already processed (idempotent duplicate)`
          });
          return res.status(200).json({ received: true, idempotentDuplicate: true });
        }

        // Record processed webhook event
        await db.insert(processedWebhooks).values({
          id: `wh_${crypto.randomUUID().slice(0, 8)}`,
          eventId,
          provider: "stripe",
          payloadHash,
          processedAt: new Date()
        });

        SecurityLogger.log({
          eventType: "webhook.processed",
          ipAddress: req.ip,
          message: `Payment webhook event '${eventId}' processed successfully`
        });

        return res.status(200).json({ received: true, eventId });
      } catch (err: any) {
        return res.status(500).json({ error: "Failed to persist webhook idempotency status." });
      }
    }
  );

  // 6 & 11. Secure File Upload with 10MB raw limit, signature & MIME validation (#6, #11)
  app.post(
    "/api/uploads",
    express.raw({ type: "*/*", limit: "10mb" }),
    async (req, res) => {
      if (!await resolveSession(req)) return res.status(401).json({ error: 'Authentication required.' });
      const filenameHeader = (req.headers["x-file-name"] as string) || "unnamed_upload.bin";
      const rawMime = req.headers["content-type"];
      const claimedMime = Array.isArray(rawMime) ? rawMime[0] : (rawMime || "application/octet-stream");
      const buffer = req.body as Buffer;


      if (!buffer || !Buffer.isBuffer(buffer)) {
        return res.status(400).json({ error: "Missing or invalid binary file body." });
      }

      const result = UploadValidator.validateUpload(buffer, filenameHeader, claimedMime);

      if (!result.valid) {
        SecurityLogger.log({
          eventType: "upload.rejected",
          ipAddress: req.ip,
          message: `Upload rejected: ${result.error}`,
          metadata: { filename: filenameHeader, size: buffer.length }
        });
        return res.status(400).json({ error: result.error });
      }

      SecurityLogger.log({
        eventType: "upload.accepted",
        ipAddress: req.ip,
        message: `Upload validated and accepted: ${result.sanitizedFilename}`,
        metadata: { objectKey: result.objectKey, mime: result.detectedMimeType, size: buffer.length }
      });

      return res.status(201).json({
        success: true,
        objectKey: result.objectKey,
        sanitizedFilename: result.sanitizedFilename,
        mimeType: result.detectedMimeType,
        sizeBytes: buffer.length
      });
    }
  );

  // 11. Global JSON Body Parser limited to 100KB (#11)
  app.use(express.json({ limit: "100kb" }));

  // 2. CSRF Token Issuance Endpoint (#2)
  app.get("/api/csrf-token", async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authenticated = await resolveSession(req);
    if (!authenticated && parseCookies(req.headers.cookie)[SessionSecurity.COOKIE_NAME]) res.clearCookie(SessionSecurity.COOKIE_NAME, { path: '/' });
    return res.json({ csrfToken: authenticated?.session.csrfToken || SessionSecurity.generateCsrfToken() });
  });

  // "Continue with Google": browser redirects to and from Google (no JSON body)
  app.use(createGoogleAuthRouter());

  // Server-side test execution REST API (plans + runs, 202 queue flow)
  app.use(createTestExecutionRouter());

  // Mount tRPC API handler
  app.use(
    "/trpc",
    trpcExpress.createExpressMiddleware({
      router: appRouter,
      createContext
    })
  );

  // Helper to resolve authenticated userId from session cookie or headers
  async function resolveUserId(req: express.Request): Promise<string | null> {
    return (await resolveSession(req))?.user.id || null;
  }

  // Real-time SSE Notification Stream
  app.get("/api/notifications/stream", async (req, res) => {
    const userId = await resolveUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-store",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no"
    });

    res.write(`event: connected\ndata: ${JSON.stringify({ status: "connected", userId })}\n\n`);
    RealtimeNotificationManager.registerConnection(userId, res);

    const keepaliveInterval = setInterval(async () => {
      try {
        if (!await resolveSession(req)) return res.end();
        res.write(": keepalive\n\n");
      } catch { res.end(); }
    }, 15000);

    req.on("close", () => {
      clearInterval(keepaliveInterval);
    });
  });

  // Presence Heartbeat Endpoint
  app.post("/api/presence/heartbeat", async (req, res) => {
    const userId = await resolveUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { deviceId, visible } = req.body || {};
    if (!deviceId) {
      return res.status(400).json({ error: "deviceId is required" });
    }

    PresenceService.updatePresence(userId, String(deviceId), Boolean(visible));
    return res.json({ success: true, timestamp: Date.now() });
  });

  // REST Health Check
  app.get("/health", (req, res) => {
    res.json({ status: "ok", service: "Ratecap Control Plane API" });
  });

  // 11. Global Payload Too Large error handler (#11)
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && (err.type === "entity.too.large" || err.status === 413)) {
      SecurityLogger.log({
        eventType: "rate_limit.exceeded",
        ipAddress: req.ip,
        message: `Payload Too Large rejected: ${err.message}`
      });
      return res.status(413).json({ error: "Payload Too Large: Request body exceeds maximum allowable limit." });
    }
    next(err);
  });

  app.use(jsonErrorHandler);

  return app;
}
