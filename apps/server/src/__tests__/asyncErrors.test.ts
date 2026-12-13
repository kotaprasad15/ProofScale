import assert from "node:assert";
import { test, describe, before, after } from "node:test";
import express, { Router } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { forwardAsyncErrors, jsonErrorHandler } from "../middleware/asyncErrors.js";

describe("A failing async route answers with an error instead of stopping the API", () => {
  let server: Server;
  let base = "";
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);

  before(() => {
    process.on("unhandledRejection", onUnhandled);
    const app = forwardAsyncErrors(express());
    const router = forwardAsyncErrors(Router());
    router.get("/router-fails", async () => {
      throw new Error('column test_runs.planId does not exist');
    });
    app.use(router);
    app.get("/app-fails", async () => {
      await Promise.resolve();
      throw new Error("database unavailable");
    });
    app.get("/sync-fails", () => {
      throw new Error("sync failure");
    });
    app.get("/ok", async (_req, res) => {
      res.json({ ok: true });
    });
    app.use(jsonErrorHandler);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(() => {
    server.close();
    process.off("unhandledRejection", onUnhandled);
  });

  test("async errors in routers and the app become a JSON 500 without a stack trace", async () => {
    for (const path of ["/router-fails", "/app-fails", "/sync-fails"]) {
      const res = await fetch(base + path);
      assert.strictEqual(res.status, 500, path);
      const body = await res.json();
      assert.match(body.error, /Something went wrong/);
      assert.ok(!JSON.stringify(body).includes("planId"), "no internal details leak");
    }
    assert.deepStrictEqual(unhandled, []);
  });

  test("the server keeps answering other requests afterwards", async () => {
    const res = await fetch(`${base}/ok`);
    assert.deepStrictEqual(await res.json(), { ok: true });
  });
});
