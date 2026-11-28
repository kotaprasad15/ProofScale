# Ratecap (formerly ProofScale) — Complete Beginner's Guide & Interview Playbook

> **Who this is for:** you, preparing to explain this project in an interview, starting from zero technical knowledge.
> **How to use it:** read Parts 1–4 first (concepts + big picture), then Part 5 (the workflow), then skim Part 6 (the code, file by file), and rehearse Part 7 (interview answers).

---

## A note on scope (read this first — it keeps you honest in the interview)

The repository has about **31,500 lines of TypeScript** across ~250 files. A lot of that is UI animation, CSS, tests, and database migrations.

| What | How it is covered here |
|---|---|
| The **core logic** (scoring, safety guards, load-test engine, queue/worker, scheduler, run-trigger, auth/permissions, API server, frontend entry + API client) | **Explained section by section, with the real code quoted and every statement explained** (Part 6) |
| Frontend visual components (Home page, animations, glass cards, cursor, aurora background, etc.) | Explained at **purpose level** only — I did not read each of them line by line |
| Tests, SQL migrations, CSS, images in `/loaded` | Mentioned, not explained |

If an interviewer asks about a file listed in the second row, say what it is *for* (this guide tells you) and offer to walk through the core engine instead.

---

# PART 1 — The 60-second version

**Ratecap** is a website where a software team can point a safe, controlled "fake crowd" of visitors at their API (a web service) and find out: *"Can this handle real traffic, and how ready is it to launch?"*

You give it: a web address to test, a list of requests to send, and limits (how many fake users, for how long).
It does: sends those requests from a background worker, measures what happened (speed, errors, requests per second), and turns the numbers into a **0–100 readiness score** with a label such as *Ready* or *Not ready*, plus a shareable report.

What makes it more than a toy:

1. **Safety first.** It refuses dangerous targets (your own internal network, cloud secret endpoints), caps how hard it can hit anything, and has a global emergency "kill switch".
2. **Deterministic scoring.** Same numbers in → same score out. No AI guessing. The formula is versioned (`mvp-1`).
3. **Two-part architecture.** The website/API (control plane) never runs tests itself; a separate worker (execution plane) does, coordinated through a database queue.
4. **Multi-tenant.** Companies (organizations) own projects; people have roles (owner, admin, member, tester) that control what they may do.
5. **Durable scheduling.** Tests can be scheduled (e.g. every night); the schedule lives in the database and survives crashes without running a test twice.

---

# PART 2 — Glossary (zero-knowledge friendly)

| Term | Plain-English meaning | Where it shows up |
|---|---|---|
| **API / endpoint** | A web address a program can talk to (e.g. `https://shop.com/api/products`). Not a web page for humans. | The thing Ratecap tests |
| **HTTP request / response** | One message sent to an API and the reply. Has a *method* (GET = read, POST = create), a *path*, and the reply has a *status code* (200 = OK, 404 = not found, 500 = server broke). | Everywhere |
| **Load test** | Sending lots of requests at once to see how the service behaves under pressure. | The whole product |
| **Virtual user (VU)** | One simulated visitor. 10 VUs = 10 simulated visitors hammering the API in parallel. | `virtualUsers` in the plan |
| **Latency** | How long one request took (ms = milliseconds). | Metrics |
| **p50 / p95 / p99** | "Percentiles". p95 = 95% of requests were this fast or faster. It shows the *slow tail* that average hides. | `percentile()` in metrics.ts |
| **RPS (throughput)** | Requests Per Second the system actually handled. | Capacity score |
| **Error rate** | % of requests that failed. | Reliability score |
| **Timeout** | A request that took so long we gave up. | Stability score |
| **SSRF** | *Server-Side Request Forgery*: tricking a server into calling addresses it shouldn't — e.g. internal admin panels or cloud secret keys. Because Ratecap *sends requests to user-supplied addresses*, SSRF is the #1 risk. | `ipGuard.ts`, `urlSanitizer.ts` |
| **Private / loopback IP** | Addresses only valid inside a network (`10.x.x.x`, `192.168.x.x`, `127.0.0.1`). Blocked as targets. | `ipGuard.ts` |
| **Kill switch** | One global "stop everything" button. | `killSwitch.ts` |
| **Control plane vs execution plane** | Control plane = the "management office" (UI, API, database rules). Execution plane = the "workers on the floor" doing the heavy job. | Architecture |
| **Queue** | A to-do list. API adds "run this test" rows; workers take them one at a time. | `test_runs` table, status `queued` |
| **Lease** | A time-limited claim: "Worker A owns this job for 60 seconds; renew it or someone else may take it." Prevents lost jobs if a worker crashes. | `QueueManager.ts` |
| **Atomic** | "All-or-nothing, can't be interrupted halfway." Used so two workers can never grab the same job. | `claimNextJob` |
| **Idempotent** | Doing it twice has the same effect as once. Used so a schedule can't trigger two tests for one time slot. | Scheduler |
| **Monorepo** | Several apps/packages in ONE repository, sharing code. | Whole repo |
| **TypeScript** | JavaScript with *types* (labels saying "this is a number / text") so mistakes are caught early. | All code |
| **Node.js** | Runs JavaScript on a server (outside a browser). | Server + worker |
| **Express** | A small Node library for building web servers. | `apps/server` |
| **tRPC** | Lets the frontend call backend functions like normal functions, with type safety, instead of hand-writing URLs. | Most of the API |
| **REST** | The classic style: URLs like `POST /api/test-runs`. | The test-execution endpoints |
| **React** | Library for building the website UI from components. | `apps/web` |
| **Vite** | Tool that builds/serves the React app quickly. | `apps/web` |
| **Tailwind CSS** | Styling by adding small utility classes. | `apps/web` |
| **Drizzle ORM** | Lets code talk to the database using TypeScript instead of raw SQL. | `packages/db` |
| **SQLite / PostgreSQL** | Two databases. SQLite = a single local file (dev). Postgres = a real server database (production). | `packages/db` |
| **Zod** | Library that checks incoming data has the right shape. | `packages/shared` |
| **RBAC** | Role-Based Access Control: what you may do depends on your role. | `authorizationService.ts` |
| **Multi-tenant** | Many separate customers share one system without seeing each other's data. | Organizations/projects |
| **SHA-256 hash** | A one-way scramble. You can check "does this match?" but can't recover the original. Used for share links and session tokens so a database leak doesn't expose them. | Sessions, shares |
| **scrypt** | A deliberately slow password-hashing method so guessing passwords is expensive. | `passwordService.ts` |
| **CSRF** | An attack where another website makes your browser perform actions on a site you're logged into. Defended with a secret token. | `sessionSecurity.ts`, app.ts |
| **SSE (Server-Sent Events)** | Server pushes live updates to the browser over a held-open connection. | Notifications |
| **Cron** | A compact schedule format, e.g. `0 2 * * *` = "every day at 02:00". | Scheduler |
| **k6** | A well-known open-source load-testing tool. | Legacy worker path |

---

# PART 3 — The big picture

## 3.1 Analogy: a restaurant

- **Dining room + front desk** = the **web app + API** (control plane). Takes orders, checks who you are, writes tickets.
- **Ticket rail** = the **database queue** (`test_runs` rows with status `queued`).
- **Kitchen staff** = the **worker** (execution plane). Takes a ticket, cooks (sends the load), reports back.
- **Health inspector** = the **safety layer**: SSRF guard, caps, kill switch.
- **Manager's rulebook** = the **scoring engine**: turns raw numbers into a grade.

The front desk never cooks. That separation is the central design idea.

## 3.2 Diagram

```
 Browser (React app)
    │  tRPC + REST
    ▼
 Control Plane API (Express)  ── checks login, role, safety rules
    │  writes a row: status = "queued"
    ▼
 DATABASE  (the shared to-do list + history)
    ▲  worker polls every ~1.5–2 s, atomically claims a job
    │
 Worker (execution plane)
    │  sends controlled HTTP traffic
    ▼
 Target API being tested  (customer's staging server)
```

The **database is the contract** between the two sides. They never call each other directly. That is why you can run 1 or 10 workers and restart any part without losing work.

---

# PART 4 — Tech stack and *why* (interview-ready reasons)

| Layer | Choice | Why you can say it was chosen |
|---|---|---|
| Frontend | React 19 + Vite + Tailwind + Recharts + Framer Motion | Component model for a dashboard; Vite for fast builds; Recharts for latency/score charts; Framer Motion for the animated "Morphism" design system |
| Backend API | Node.js + Express + tRPC v11 | One language (TypeScript) end to end; tRPC gives type-safe calls from UI to server; Express for the REST endpoints and middleware |
| Validation | Zod | Reject malformed input at the door |
| Database | Drizzle ORM → SQLite (dev) / PostgreSQL (prod) | Local dev needs zero setup; production uses a managed Postgres |
| Worker | Node.js + native `fetch` (+ legacy k6 path) | The custom engine gives full control over safety caps and exact measurements |
| Hosting | Vercel (web), Railway/Render (API + worker) | Static front-end on a CDN; long-running processes on a service host |
| Structure | npm workspaces monorepo | `packages/shared` code (scoring, safety) is used by server **and** worker, so rules can't drift apart |

---

# PART 5 — The end-to-end workflow (what actually happens)

Follow one test from click to report.

### Step 0 — Sign in & workspace
1. User logs in. The server creates a **session**: a random 32-byte token is sent to the browser as a secure cookie (`ps_session`); only the **SHA-256 hash** of the token is stored in the database.
2. Every later request carries that cookie. The server hashes it, looks it up, and loads the user.
3. The server figures out which **organization** (company) and **project** the user is working in and computes their **permissions** from their role.

### Step 1 — Register a target
The user adds the web address to test. Server rules:
- must be `http`/`https` only; no `user:pass@` inside the URL; dangerous ports (SSH 22, MySQL 3306, Redis 6379, …) refused;
- the hostname is looked up in DNS and **rejected if it points to a private/internal address**;
- the user must confirm they are authorized to test it.

### Step 2 — Build a test plan
A **test plan** = the list of requests (method + path + optional headers/body), the number of virtual users, duration, max requests per second, per-request timeout, and pass/fail thresholds (e.g. "p95 under 500 ms, errors under 1%").
- Plans start as **draft**, and must be **approved** by someone with permission before they can run.
- Forbidden: `Authorization`/`Cookie` headers, anything that *looks* like a secret (`Bearer …`, `sk-…`), `..` in paths, control characters, oversized bodies.

### Step 3 — Start a run
`POST /api/test-runs` with only `{ testPlanId }`. The server does a long list of checks (see Part 6.M) and, if all pass, **inserts a row with status `queued`** and replies **202 Accepted** immediately. The plan is stored as an **immutable snapshot** (`envelope`) so later edits can't change what a past run tested.

### Step 4 — Worker claims the job
The worker polls the database. It finds a `queued` row and does a compare-and-swap update: *"set status=starting WHERE id=X AND status='queued'"*. Only one worker can win; losers get nothing and move on.

### Step 5 — Execution
For each virtual user, a loop runs until the time is up:
1. pick the next request in the list (round-robin),
2. wait for a **token** from the shared rate limiter (so the total never exceeds max RPS),
3. send it with a hard **timeout**,
4. record a **sample**: which request, how long, status, ok/not-ok, error type.
Cancellation is checked continuously; if a user cancels, the run stops.

### Step 6 — Metrics
After the run, every number is **computed from the recorded samples** — total requests, failures, error %, RPS, p50/p95/p99 — and compared with the plan's thresholds to give pass/fail per check.

### Step 7 — Scoring (the 0–100 grade)
Five weighted categories → one number → a label (details and worked example in Part 6.B).

### Step 8 — Findings, artifacts, events, notifications
The system writes human-readable **findings** (what went wrong, evidence, recommendation), stores raw-output metadata with a checksum (14-day retention), logs **run events**, and publishes a lifecycle event so users get notified (in-app toast, live SSE stream, or web push if they're away).

### Step 9 — Report & sharing
The user opens the report, can export it (.md / .json), compare runs, and create a **share link**: a random token is generated, only its **SHA-256 hash** is stored, it expires in N days, and it can be **revoked** with one click.

### Step 10 (optional) — Schedules
A schedule is a **database row** (one-time or cron + timezone). A loop in the API process wakes every 30 s, finds due schedules, **claims** each occurrence with a unique key, and creates a run through the *same* safe path as a manual run — so a schedule created last month still obeys *today's* safety rules and the kill switch.

---

# PART 6 — The code, file by file

> Format: the real code is quoted, followed by a plain-English explanation of each statement. File paths are relative to the repo root.
> Reading tip: `export` = "other files may use this". `async/await` = "this takes time (network/database), wait for it without freezing everything". `?.` = "only if it exists". `??` = "use this default if empty".

## 6.A `packages/shared/src/constants.ts` — the numbers everything else uses

```ts
export const SCORING_VERSION = "mvp-1";
```
Names the scoring formula version. It is saved with each result, so if you change the formula later, old reports still say which formula produced them. (This is why the README says "versioned".)

```ts
export const CATEGORY_WEIGHTS = {
  reliability: 0.30, latency: 0.25, capacityBehavior: 0.20, stability: 0.15, readinessHygiene: 0.10
} as const;
```
How much each category counts toward the final score. They add up to 1.00 (100%). `as const` freezes the values so code can't accidentally change them.

```ts
export const SAFETY_CAPS = {
  MAX_VIRTUAL_USERS: 100, MAX_DURATION_SECONDS: 600, MAX_RAMP_UP_SECONDS: 120,
  MAX_REQUEST_TIMEOUT_MS: 30000, MAX_BODY_SIZE_BYTES: 1024 * 1024
} as const;
```
Hard upper limits (100 users, 10 minutes, 120 s ramp-up, 30 s timeout, 1 MB body). Used by the older k6 path. *(Note: the newer server-side path uses stricter limits — see 6.F.)*

`STANDARD_LIMITATIONS` is four sentences attached to every report, saying the results are from synthetic load and are not a guarantee. Honest disclaimers are part of the product.

---

## 6.B `packages/shared/src/scoring/ScoringEngine.ts` — turning numbers into a grade

This is a **pure function**: same inputs → same output, no database, no randomness. Easy to test and to defend.

```ts
export function calculateReadinessScore(metrics, thresholds, testDurationSec = 30): ScoreBreakdown
```
Takes the measured `metrics`, the plan's `thresholds`, and how long the test ran. Returns a `ScoreBreakdown`.

### 1) Reliability (30%)
```ts
const errorRatePercent = metrics.errorRate * 100;
const reliabilityScoreValue = Math.max(Math.round(100 - errorRatePercent * 5), 0);
const reliabilityPassed = metrics.errorRate <= (thresholds.maxErrorRate ?? 0.01);
if (metrics.errorRate > 0.05) criticalFailures.push(...);
```
- `errorRate` is stored as a fraction (0.02 = 2%). Multiply by 100 to get a percent.
- Start at 100 and **subtract 5 points per 1% error**. 2% errors → 90. 20%+ errors → 0 (`Math.max(…, 0)` stops it going negative).
- "Passed" means the error rate is within the plan's limit (default 1%).
- If errors exceed **5%**, a *critical failure* is recorded — this triggers the hard cap later.

### 2) Latency (25%)
```ts
const maxP95 = thresholds.maxP95Ms || 2000;
let latencyScoreValue = 100;
if (metrics.p95Ms > maxP95) {
  const latencyExcessRatio = (metrics.p95Ms - maxP95) / maxP95;
  latencyScoreValue = Math.max(Math.round(100 - latencyExcessRatio * 50), 0);
}
```
- Compares the **p95** latency to the allowed maximum (default 2000 ms).
- Under the limit → full 100. Over it → lose 50 points per 100% overshoot. If p95 is 50% over the limit → 100 − 25 = 75. Twice the limit (100% over) → 50.

### 3) Capacity behavior (20%)
```ts
if (thresholds.minRps && thresholds.minRps > 0) {
  if (metrics.throughputRps < thresholds.minRps) {
    capacityScoreValue = Math.max(Math.round((metrics.throughputRps / thresholds.minRps) * 100), 0);
  }
}
```
- Only applies if the plan set a minimum RPS. Hitting 40 RPS when 50 was required → 80%.

### 4) Stability (15%)
```ts
if (metrics.timeouts > 0) {
  const timeoutRatio = metrics.timeouts / Math.max(metrics.totalRequests, 1);
  stabilityScoreValue = Math.max(Math.round(100 - timeoutRatio * 100 * 10), 0);
}
```
- Looks **only at timeouts**: lose 10 points per 1% of requests that timed out. `Math.max(totalRequests, 1)` prevents dividing by zero.

### 5) Readiness hygiene (10%)
```ts
const hygieneScoreValue = 100;
```
Currently a **fixed 100** (a placeholder for future health-endpoint checks). Be upfront about that if asked.

### Combine, cap, label
```ts
const rawOverall = Math.round(rel*0.30 + lat*0.25 + cap*0.20 + stab*0.15 + hyg*0.10);
let overallScore = Math.min(rawOverall, 100);
if (criticalFailures.length > 0) overallScore = Math.min(overallScore, 49);
```
Weighted sum, then **if any critical failure exists, the score cannot exceed 49** — no amount of good latency can hide a >5% error rate.

```ts
label: <50 "Not ready" | <75 "Needs investigation" | <90 "Conditionally ready" | else "Ready"
confidence: totalRequests<30 or duration<10s → "low"; <100 requests or <30s → "medium"; else "high"
```
Confidence tells the reader how much to trust the number: a 5-second test with 12 requests proves little.

### Worked example (great to rehearse)
Measured: 2% errors, p95 = 750 ms (limit 500), 40 RPS (min 50), 3 timeouts in 1,000 requests, 60-second test.
- Reliability = 100 − 2×5 = **90**
- Latency: 750 is 50% over 500 → 100 − 25 = **75**
- Capacity = 40/50 = **80**
- Stability: 0.3% timeouts → 100 − 0.3×10 = **97**
- Hygiene = **100**
- Overall = 90×0.30 + 75×0.25 + 80×0.20 + 97×0.15 + 100×0.10 = 27 + 18.75 + 16 + 14.55 + 10 = 86.3 → **86 → "Conditionally ready"**, confidence **high**.

If errors had been 6%: reliability 70, a critical failure appears, and the final score is capped at **49 → "Not ready"** even if everything else were perfect.

`buildCategoryScore` simply packages `{score, weight, weightedScore, passed, notes}` so the UI can show each category with an explanation like "Measured p95: 750ms (Threshold: 500ms)".

---

## 6.C `packages/shared/src/safety/ipGuard.ts` — "is this address allowed?"

Everything here answers one question: *is this IP address in a range we must never send traffic to?*

- `isIPv4(ip)`: splits on dots, requires exactly 4 parts, each all digits, 0–255, and no leading zeros (`"010"` is rejected because some systems read it as octal — a known SSRF trick).
- `isIPv6(ip)`: recognises `::1`, `::`, and general IPv6 patterns.
- `isPrivateIPv4(ip)` blocks:
  | Range | Meaning |
  |---|---|
  | `0.x.x.x` | "this network" |
  | `127.x.x.x` | loopback (the machine itself) |
  | `10.x.x.x`, `172.16–31.x.x`, `192.168.x.x` | private company/home networks |
  | `169.254.x.x` | link-local — includes **`169.254.169.254`, the cloud-provider metadata address that can leak cloud credentials** |
  | `100.64–127.x.x` | carrier-grade NAT |
  | `192.0.2.x`, `198.51.100.x`, `203.0.113.x` | documentation/test ranges |
  | `224+` | multicast & reserved |
- `isPrivateIPv6(ip)`: blocks `::1`, `::`, link-local `fe80::/10`, unique-local `fc00::/7`, and **IPv4-mapped addresses** like `::ffff:127.0.0.1` (an attacker's trick to disguise a private IPv4 inside IPv6) by extracting the IPv4 part and re-checking it.
- `isBlockedIP(ip, allowPrivate=false)`: the one function others call. If `allowPrivate` is true (local dev) → never block. IPv4/IPv6 → use the checks above. **Anything that isn't a valid IP → blocked** ("fail closed": when unsure, say no).

---

## 6.D `packages/shared/src/safety/urlSanitizer.ts`

**`sanitizeTargetUrl(rawUrl)`** — cleans and checks the *text* of a URL:
1. `new URL(rawUrl)` in a `try/catch` → malformed text is rejected.
2. Only `http:` / `https:` allowed (blocks `file://`, `ftp://`, `gopher://` tricks).
3. Rejects `http://user:pass@host` (credentials in URLs).
4. `parsed.hash = ""` removes `#fragment`.
5. Works out the port (explicit, else 443 for https / 80 for http) and rejects a blocklist: 21 FTP, 22 SSH, 23 Telnet, 25 SMTP, 53 DNS, 110 POP3, 143 IMAP, 3306 MySQL, 5432 Postgres, 6379 Redis, 11211 Memcached, 27017 MongoDB.
6. Returns the normalized URL and the host.

**`validateTargetHostDns(hostname, {allowPrivateIPs})`** — checks where the name *actually points*:
1. Strips a `:port` from the hostname.
2. If it's already an IP literal → check with `isBlockedIP`.
3. `localhost` is special-cased as `127.0.0.1`.
4. Otherwise it does a real DNS lookup (`dns.promises.lookup(host, {all:true})`) and gets **all** IPs. If **any** one is private → the whole target is refused. (Checking *every* IP matters: a hostname could return one public and one private address.)
5. DNS failure → refused.

Why two functions? A URL like `https://harmless-looking.example.com` can have its DNS point at `10.0.0.5`. Text checks alone can't catch that — DNS checks can.

---

## 6.E `packages/shared/src/safety/killSwitch.ts`

A single object holding `{enabled, reason, activatedBy, activatedAt}` in **memory**.
- `activate(reason, by)` turns it on with a timestamp; `deactivate()` clears it; `isActivated()` is what run-creation code checks; `getState()` returns a *copy* (`{...state}`) so outsiders can't mutate it.
- **Limitation to know:** it lives in one process's memory. If you run two API servers, flipping it on one doesn't affect the other. The project's own docs say so ("currently process-local").

---

## 6.F `packages/shared/src/testExec/` — limits, metrics, redaction

### `limits.ts` — the *server-side engine's* guardrails
`MAX_VIRTUAL_USERS: 50`, `MAX_DURATION_SECONDS: 300`, `MAX_REQUESTS_PER_SECOND: 100`, `MAX_REQUEST_TIMEOUT_MS: 30_000`, `MIN_REQUEST_TIMEOUT_MS: 250`, `MAX_REQUESTS_PER_PLAN: 25`, `MAX_REQUEST_BODY_BYTES` and `MAX_RESPONSE_BODY_BYTES: 64KB`, `MAX_REDIRECTS: 3`, `MAX_SAMPLES_PER_RUN: 100_000` (bounds memory and DB size).
`LOCAL_DEV_HOSTNAMES` = `localhost, 127.0.0.1, [::1], 0.0.0.0`: the only hosts allowed to use plain `http`. Remote targets must be HTTPS.

### `metrics.ts` — every number from real data
```ts
export function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length);
  const idx = Math.min(Math.max(rank - 1, 0), sorted.length - 1);
  return sorted[idx];
}
```
"Nearest-rank" percentile. Example: sorted latencies `[10,20,30,40,50,60,70,80,90,100]`, p95 → rank = ceil(0.95×10) = 10 → index 9 → **100 ms**; p50 → rank 5 → index 4 → **50 ms**. `Math.min/Math.max` keep the index inside the array.

`computeRunResult(...)`:
1. `totalRequests = samples.length`; `successfulRequests` = samples with `ok`; `failedRequests` = the rest.
2. `durationSeconds = (finish − start) / 1000`; `requestsPerSecond = total / duration` (rounded to 2 decimals; 0 if duration is 0).
3. `errorRatePercent = failed / total × 100` (2 decimals).
4. Latencies are extracted, **sorted ascending**, and p50/p95/p99 are taken.
5. Builds a **threshold check** for each metric: `{actual, limit, passed}`. If the plan set no limit, that check passes automatically. p99 is only checked if a p99 limit exists.
6. `passed = p95ok && errorOk && rpsOk && (p99ok ?? true) && !cancelled` — **a cancelled run can never "pass"**.
7. Returns everything, keeping at most `MAX_SAMPLES_PER_RUN` raw samples.

`computeProgress(...)` makes the live counters (elapsed time, totals, current RPS).

### `redaction.ts` — never leak secrets into logs
- `REDACTED_HEADER_NAMES` (authorization, cookie, set-cookie, x-api-key, tokens…) → value replaced by `[REDACTED]`.
- `SENSITIVE_BODY_KEYS` is a regex matching key names like password/secret/token/api key/card/ssn.
- `redactPlanForLogging(plan)` builds a log-safe summary (counts, names, paths; headers redacted; bodies reduced to `hasBody: true/false`).
- `redactBodyForLogging(body)`: primitives → `"[omitted]"`; arrays → `"[array of N items]"`; objects → sensitive keys redacted, nested objects collapsed to `"[object]"`.

### `validation.ts` — the plan "bouncer"
Pure (no network). Runs on the API **and again on the worker** ("defense in depth": never trust a single check).
`validateTestRequest` checks each request: name/id present; `path` must start with `/`, contain no control characters and no `..`; header names must be `[a-z0-9-]`; forbidden headers (`host`, `content-length`, `connection`, `transfer-encoding`, `authorization`, `cookie`, …); header values must not contain control characters or **look like secrets** (`Bearer …`, `Basic …`, `sk-…`, `ghp_…`, `secret=`); a body is only allowed for POST/PUT/PATCH, must be JSON-serializable and ≤ 64 KB.
`validateTestPlan` then checks the plan-level numbers against `TEST_EXEC_LIMITS` and the target URL rules (HTTPS for remote hosts, no embedded credentials, no private IP literals) and supports an organization tightening — never raising — the user cap. *(I read the first ~140 lines of this 273-line file; the plan-level part is described from the limits file and the project README.)*

---

## 6.G `apps/worker/src/runner/testWorker.ts` — the load-test engine (the heart)

**Lines 28–46 `CancellationSignal`**: a tiny "stop flag". `cancel(reason)` sets it once; `isCancelled` lets loops ask "should I stop?".

**Lines 48–53 `PlanValidationError`**: an error that carries the list of validation issues.

**Lines 84–114 `RateLimiter` — token bucket.** Picture a bucket that gets refilled with `maxPerSecond` tokens each second, up to a capacity. A request must take a token to go. 
```ts
async acquire() {
  for (;;) {
    if (this.tokens >= 1) { this.tokens -= 1; return; }          // have a token: go
    const elapsed = (now - this.lastRefill) / 1000;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.maxPerSecond); // refill
    ...
    await sleep(Math.min(waitMs, 250));                          // otherwise wait a bit and retry
  }
}
```
One limiter is **shared by all virtual users**, so the *total* request rate can never exceed the plan's limit no matter how many users there are.

**Lines 121–159 `classifyError`**: converts messy low-level errors into categories the product understands: **timeout** (AbortError, "timed out", ETIMEDOUT), **dns_failure** (ENOTFOUND, EAI_AGAIN, getaddrinfo), **connection_failure** (ECONNREFUSED, ECONNRESET, EHOSTUNREACH, "socket hang up", "fetch failed"), else **unknown**. Categories let reports say *why* things failed, not just *that* they failed.

**Lines 168–189 `buildRequestUrl`**: builds the full URL from base + path.
- adds a leading `/` if missing;
- **rejects `//…`** (protocol-relative paths could point at another host);
- builds with `new URL(rel, base)` and **throws if `url.origin !== base.origin`** (the path tried to escape to another site);
- appends query parameters.

**Lines 195–320 `executeSingleRequest`** — sends one request:
1. Records `start`, sets `redirectsLeft = 3`.
2. Loops: calls `fetch` with `redirect: "manual"` (we handle redirects ourselves), a `User-Agent: ProofScale-Worker/1.0` header, an `AbortSignal` for timeouts/cancel, and a body only for non-GET/DELETE methods (objects are JSON-stringified; `Content-Type: application/json` is defaulted).
3. If `fetch` throws: if the signal was aborted → report `timeout` or `aborted` (cancelled); otherwise classify the error.
4. **Redirects (status 300–399):** no `Location` header → failure; invalid location → `invalid_target`; **different origin → blocked** ("Unsafe redirect to different origin"); more than 3 hops → "Too many redirects"; otherwise follow it. This stops a target from redirecting the tester to an internal address.
5. **Response body:** read in chunks only to count bytes, **never stored**, and stop reading after 1,000,000 bytes (so a huge response can't eat memory).
6. `ok = status 200–399`. A `429` is tagged `rate_limit_rejection`, other failures `http_error`. Latency = end − start.

**Lines 323–344 `linkSignals`**: makes an `AbortController` with (a) a timer that aborts with reason `"timeout"` after `timeoutMs`, and (b) a 50 ms interval that aborts with reason `"cancelled"` if the run was cancelled. Returns `clear()` to remove both timers (done in a `finally`, so they never leak).

**Lines 350–447 `executeTestPlan`** — the whole run:
1. **Re-validate** the plan (defense in depth). `skipEnvelopeLimits` is a *test-only* switch.
2. Keep only `enabled` requests; none → error.
3. `startedAtMs = now`, `deadline = start + durationSeconds*1000`.
4. Create **one RateLimiter** and an empty `samples` array.
5. `Array.from({length: virtualUsers}, …)` creates one async "virtual user" per slot. Each runs:
   ```ts
   while (Date.now() < deadline && !cancellation.isCancelled) {
     pick next request (round-robin: index % enabledRequests.length)
     build URL  → if impossible, record "invalid_target", cancel the whole run, stop
     await limiter.acquire()            // wait for permission
     re-check deadline/cancel
     send with timeout                  // executeSingleRequest
     push a sample {requestId, name, virtualUserId, method, status, latencyMs, ok, errorType, errorMessage, timestamp}
   }
   ```
6. `await Promise.all(virtualUserTasks)` — wait for every virtual user to finish (they run **concurrently**).
7. Return samples + start/finish + cancelled info.

`runTestPlan` = execute + `computeRunResult`. `newRunId()` makes ids like `run_ab12cd34ef56`.

---

## 6.H The worker: claiming, leases, and running jobs

### `apps/worker/src/queue/QueueManager.ts`
**`claimNextJob(workerId, lease=60s)`**
1. `SELECT` one run with `status='queued'` (or a specific id).
2. `UPDATE … SET status='starting', workerId, leaseOwner, leaseExpiresAt=now+60s, attemptCount+1 … WHERE id=? AND status='queued' RETURNING *`.
   The `AND status='queued'` is the trick: if two workers race, only one UPDATE matches, the other gets **no row back** and returns `null` ("race lost"). That is the *atomic claim*.
3. Loads the plan and target, writes a `run_events` row ("Job claimed by worker…"), returns `{run, plan, target}`.

**`renewLease`**: pushes `leaseExpiresAt` forward another 60 s, but only `WHERE leaseOwner = workerId` (you can't renew someone else's job).

**`reclaimExpiredLeases(maxAttempts=3)`**: finds runs stuck in `starting`/`running` whose lease has expired (worker crashed). If `attemptCount >= 3` → mark **failed** with a message; otherwise put it back to **queued** so another worker retries. Each action logs a run event. This is the self-healing mechanism.

### `apps/worker/src/index.ts` — the legacy (k6-style) poll loop
- Loads `.env` files; creates `WORKER_ID` (env or `worker_<random>`); `POLL_INTERVAL_MS = 2000`.
- `pollAndExecute()`: (1) reclaim expired leases, (2) claim next job, (3) if found: parse the plan's JSON columns (`scenarios`, `loadProfile`, `thresholds`), report **started**, start a **15-second lease-renewal timer**, run `executeLoadTest(...)` while passing a `checkCancellation` function (reads the DB and returns true when status is `cancelling`), clear the timer, then report **completed** (metrics + raw output) or **failed**.
- `finally { setTimeout(pollAndExecute, 2000) }` — schedules the next poll **no matter what**, so one error never kills the worker.
- `if (NODE_ENV !== "test")` it starts both loops: the k6-style one and `startServerSideRunLoop()`.

### `apps/worker/src/services/serverSideRunService.ts` — the newer loop
- `claimNextServerSideRun`: selects up to 5 `queued` rows with `runKind='server_side'`; for each, does the same compare-and-swap (`status queued → starting`); the first win returns its id.
- `executeClaimedRun`: loads the run and calls `runOne`.
- `startServerSideRunLoop(options, 1500ms)`: a `tick` function that claims a run, **fires `executeClaimedRun` without waiting** (`void …catch(log)`) so the poller keeps polling while the test runs, tracks consecutive errors (logs only the first 3), and re-schedules itself in `finally`. A `running` flag prevents starting two loops.

### `apps/worker/src/runner/testRunOrchestrator.ts` — `runOne(run, runRepo)`
1. Reads the immutable `run.envelope` (the plan snapshot); if missing → mark failed.
2. Creates a `CancellationSignal` and registers it in `activeCancellations` (a Map).
3. Sets status `running`, `startedAt`, `workerId`.
4. Starts a **1-second timer** that (a) re-reads the run from the DB — if status became `cancelling` (the API set it from another process), it flips the in-memory cancel signal; (b) saves a progress snapshot.
5. Runs the engine, then `computeRunResult`.
6. If cancelled → save status `cancelled` with partial results; else `completed` with the result.
7. `catch`: cancelled-during-error → `cancelled`; otherwise `failed` with the message cut to 500 chars.
8. `finally` removes the cancellation registration.
*Known limitation (stated in the code's own comment):* live counters are only filled in after the run finishes, so the progress bar mainly reflects elapsed time during the run.

---

## 6.I `apps/server/src/services/runTriggerService.ts` — the ONE safe door for creating runs

`createQueuedRun(planId, targetId, ctx)` is used by **both** the manual button and the scheduler, so scheduled runs get all the same protections. It never throws; it returns `{ok:true, runId}` or `{ok:false, code, message}` (so callers can show/record *why*).

Checks in order:
1. **Kill switch** on → `kill_switch_active`.
2. Plan exists (loaded **fresh** from the DB — never trust a stored copy) → else `test_plan_missing`.
3. Target exists → else `target_unauthorized`.
4. Target's project **owns** the plan's project (stops using someone else's target) → else `target_unauthorized`.
5. **Envelope re-validation** (`validatePlanEnvelope`): users 1–100 integer, duration 5–600 s integer, timeout 500–30,000 ms, ≥1 scenario → else `safety_limit_changed`. *This is why an old schedule can't bypass newer limits.*
6. **SSRF re-check**: `sanitizeTargetUrl` then `validateTargetHostDns` (private IPs allowed only if `ALLOW_PRIVATE_TARGETS=true` or not in production).
7. Insert the `test_runs` row (`status:'queued'`, `triggerSource: 'schedule'|'manual'`), a `run_events` row, and an **audit event** (who did it, for which org/project).
Any database error is caught → `run_creation_failed`.

---

## 6.J `apps/server` — the API server

### `index.ts`
Loads env, builds the app (`createApp()`), listens on `PORT` (default 3001). If the scheduler isn't disabled (`SCHEDULER_ENABLED !== "false"`) and we're not in tests, it starts it every `SCHEDULER_INTERVAL_MS` (default 30,000) and runs one extra `schedulerTick()` 3 seconds after boot to **catch up on anything missed while the server was down**.

### `app.ts` — middleware order matters (each request passes through these in sequence)
1. `hstsSecurityHeaders` — security headers (force HTTPS etc.).
2. `configureCorsOrigins()` — only approved website origins may call the API.
3. `preventSensitiveFileExposure` — blocks requests for files like `.env`.
4. `verifyCsrfProtection` — checks the CSRF token on state-changing requests.
5. `POST /api/webhooks/payment` — reads the **raw** body (needed for signature checks, max 256 KB), verifies the signature, rejects replays, and uses a `processed_webhooks` table for **idempotency** (same event id twice → "idempotentDuplicate"). *(Be ready to say whether billing is live; the endpoint exists in the code.)*
6. `POST /api/uploads` — raw body max 10 MB, validated by `UploadValidator` (file signature and MIME checks).
7. `express.json({limit:"100kb"})` — JSON bodies capped at 100 KB.
8. `GET /api/csrf-token` — returns the session's CSRF token (or a fresh guest token).
9. `createTestExecutionRouter()` — the REST endpoints in 6.K.
10. `/trpc` — all the tRPC routers.
11. `GET /api/notifications/stream` — **SSE**: authenticates, sends headers `text/event-stream`, registers the connection, and sends a `: keepalive` comment every 15 s so proxies don't close it.
12. `POST /api/presence/heartbeat` — the browser says "I'm here and visible/not"; this lets the system send a *push* notification only if the user isn't looking.
13. `GET /health` — simple "I'm alive" check.
14. Final error handler: payload-too-large → `413` + a security log.

### `trpc.ts` — layered permission "gates"
`publicProcedure` (anyone) → `protectedProcedure` (must be signed in, else UNAUTHORIZED) → `onboardedProcedure` (finished onboarding, else FORBIDDEN) → `tenantProcedure` (must belong to the active organization) → `requireOrgPermission(cap)` / `requireProjectPermission(cap)` (must hold a specific capability, e.g. `shareReports`). Each layer *adds* a rule on top of the previous one.

### `context.ts` — `createContext`: who is calling?
1. Reads the session token from the cookie `ps_session` **or** an `Authorization: Bearer` header.
2. Hashes it (SHA-256), looks for a session that is **not revoked** and **not expired**; loads the user; updates `lastActiveAt` in the background (`.catch(()=>{})` so a failure can't break the request).
3. *Dev fallback:* if no session but an `x-user-id` header is present, it finds or auto-creates that user. ⚠️ See Part 8 — this is the first thing you should harden before real production use.
4. Determines the active **organization** (header → user's last workspace → first active membership) and verifies membership; likewise the **project**.
5. `evaluatePermissions(orgRole, projectRole)` produces a flags object, and everything is returned as the request "context".

### `authz/authorizationService.ts` — the permission table
A pure function that maps roles to capabilities. Examples: only an **org owner** can `manageOrganization`; **owner/admin** can `manageMembers`, `createProject`, `viewAuditLogs`; **owner/admin/project-owner/editor** can `manageTargets`, `editTestPlans`, `shareReports`, `cancelAnyRun`; **testers** can `createRuns` (if they're on the project) and cancel their own runs.

## 6.K `apps/server/src/routes/testExecution.ts` — REST endpoints

| Endpoint | Purpose |
|---|---|
| `POST /api/test-plans` | Create a draft plan (validated) |
| `GET /api/test-plans/:id` | Read a plan |
| `PUT /api/test-plans/:id` | Edit a draft |
| `POST /api/test-plans/:id/approve` | Approve (owner/admin/editor) |
| `POST /api/test-runs` | Queue a run → **202** |
| `GET /api/test-runs/:id` | Status/progress/result |
| `POST /api/test-runs/:id/cancel` | Request cancellation |
| `GET /api/projects/:id/test-plans`, `…/test-runs` | Lists |

**`POST /api/test-runs`, step by step:**
1. `resolveAuth` — who is it? (session cookie, or the dev header). Not signed in → 401.
2. Needs the `createRuns` permission → else **403**.
3. Kill switch active → **503**.
4. Body must match the Zod schema `{testPlanId, confirmProduction?}` → else **400**. *The browser sends only an ID — never a plan to execute.*
5. Load the plan **server-side** → **404** if missing.
6. Confirm the user belongs to the plan's **organization** → else **403**.
7. Plan must be **approved** → else **400**.
8. Full `validateTestPlan` → **400** with a list of issues.
9. Production environment needs `confirmProduction: true` → else **428** (Precondition Required).
10. URL sanitization + DNS/SSRF re-check → **400**.
11. **Concurrency quota**: counts runs in `queued/starting/running/cancelling` across the org; if ≥ `MAX_CONCURRENT_RUNS_PER_ORG` (default 3) → **429**.
12. Create the run row (storing the full plan as `envelope`), log an event, write an audit record.
13. Reply **202 Accepted** `{runId, status:"queued"}`. (202 means "I accepted the job; it's not finished.")

---

## 6.L Security building blocks (`packages/shared/src/security/`)

- **`sessionSecurity.ts`**: cookie name `ps_session`; sessions last **7 days**; `generateSessionToken` = 32 random bytes (hex); `hashSessionToken` = SHA-256; CSRF tokens are random; `verifyCsrfToken` uses `crypto.timingSafeEqual` (**constant-time comparison**, so an attacker can't learn the token from tiny timing differences); cookie options: `httpOnly` (JavaScript can't read it), `secure` in production, `sameSite: "lax"`.
- **`passwordService.ts`**: passwords hashed with **scrypt** (N=16384, r=8, p=1, 16-byte random salt, 64-byte key), stored as `salt:hash`; verification recomputes and compares with `timingSafeEqual`; `runDummyVerification` burns the same time when an email doesn't exist (**prevents guessing which emails are registered**); lockout after **5 failed attempts for 15 minutes**.
- **Report sharing** (`routers/reports.ts`): `rawToken = "ps_share_" + 24 random bytes (hex)`; only `SHA-256(rawToken)` is stored; the link carries an expiry (`expiresInDays`) and `revokedAt`; viewing checks "found? revoked? expired?".

---

## 6.M The scheduler (`apps/server/src/services/schedulerService.ts`, `packages/shared/src/schedules/`)

**Time engine (`timeEngine.ts`)**: a hand-written parser for 5-field cron (`minute hour day-of-month month day-of-week`) supporting `*`, lists `1,15`, ranges `1-5`, and steps `*/10`; computes the next occurrence in the user's **time zone** (DST-aware via `Intl`) and stores UTC. No external cron library.

**Claiming (`claimDueOccurrence`)**:
1. Select up to 5 `active` schedules whose `nextRunAt <= now`.
2. For each, build `occurrenceKey = scheduleId:scheduledForEpochMs`.
3. `INSERT INTO schedule_executions … ON CONFLICT (occurrence_key) DO NOTHING RETURNING id`. A **unique index** on `occurrence_key` means if two servers race, exactly one insert succeeds; the other gets nothing → "taken". **That is the multi-instance safety guarantee.**
4. Log `schedule.occurrence_claimed`.

**Processing** then re-checks kill switch, plan and target, and calls `createQueuedRun` (6.I). If a claimed occurrence already has a `runId` (crash happened after creating the run), it **reconciles** (links bookkeeping, advances `nextRunAt`) and **never creates a second run**. Failures are recorded with a *redacted* `failureCode` (`kill_switch_active`, `target_unauthorized`, `safety_limit_changed`, …).

Crash recovery table:
| Crash happened… | Result |
|---|---|
| before claim | next tick claims normally |
| after claim, before run created | stays `claimed`; next tick re-processes (re-checking safety) |
| after run created, before bookkeeping | run already exists; reconcile, no duplicate |

Operational brakes: `SCHEDULER_ENABLED=false` stops new scheduled runs; the kill switch stops everything.

---

## 6.N Database (`packages/db/`)

Tables (from the schema folder): users, sessions, organizations, organizationMembers, projects, projectMembers, invitations, accessRequests, targets, testPlans, **testRuns**, runEvents, findings, artifacts, reportShares, readinessPolicies, baselines, assessmentSchedules (+ scheduleExecutions, schedulerState), notifications (+ rules, deliveries, push subscriptions), auditEvents, security tables (e.g. processed webhooks).

**`testRuns` (the most important table):**
- `id`, `planId`, `targetId` (with `onDelete: cascade` = delete the plan → its runs go too).
- `status`: `queued → starting → running → completed`, plus `cancelling`, `cancelled`, `failed`, `expired`.
- `workerId`, `leaseOwner`, `leaseExpiresAt`, `attemptCount` → the lease/retry machinery.
- `summaryMetricsJson`, `score`, `confidence`, `readinessLabel`, `scoreBreakdownJson`, `policySnapshotJson` → results.
- `envelopeJson` (immutable plan snapshot), `resultJson`, `progressJson`, `cancelReason`.
- `runKind`: `k6` (legacy) or `server_side` (new engine).
- `triggerSource` (`manual`/`schedule`), `scheduleId`, `scheduledFor`, timestamps.

`client.ts` picks SQLite or Postgres based on `DATABASE_URL`; migrations auto-run on startup (`migrate.ts`, `migratePg.ts`); `seed.ts` inserts demo data.

---

## 6.O Frontend (`apps/web/`)

- **`main.tsx`**: mounts React into `<div id="root">`. Wraps `<App/>` in `React.StrictMode` (extra dev-time checks) and a **`RootErrorBoundary`** — a class component that catches any crash in the UI and shows a friendly "Reload" screen instead of a blank page (`getDerivedStateFromError` flips `hasError`, `componentDidCatch` logs it).
- **`utils/trpc.ts`**: creates the typed tRPC client from the server's `AppRouter` *type* — that's how the UI knows every backend function's inputs/outputs at compile time.
- **`utils/api.ts`**: the REST client. `authHeaders()` reads the saved user from `localStorage` and attaches identity/organization headers. `handle()` turns a failed response into a readable `Error` (using the server's `error` message and its `issues` list). `testExecApi` exposes `listPlans`, `createPlan`, `getPlan`, `updatePlan`, `approvePlan`, `startRun(testPlanId, confirmProduction)`, `getRun`, `cancelRun`, `listRuns`. The base URL comes from `VITE_API_URL`.
- **`App.tsx`**: a hand-written router. `parseLocationToRoute()` maps the URL (`/`, `/signin`, `/docs`, `/plans`, `/runs`, `/reports`, `/schedules`, …) to a `{path, tab, runId, planId}` object. `MainApp` loads the current user (`trpc.auth.me`) and projects, starts the **notifications hook** (SSE + presence + push) — called at the top level on purpose, to obey React's *Rules of Hooks* — and renders loading/error states or the page for the chosen tab. Views: `TargetRegistrationView`, `TestPlanBuilderView`, `LiveRunMonitorView`, `ReportDetailView`, `RunComparisonView`, `SchedulesView`, `KillSwitchView`, `OrganizationSettingsView`, notification settings, docs/FAQ.
- **Design system "Morphism"** (`index.css`, `motion/`): CSS variables for light/dark themes, glass-style panels, an aurora background, custom cursor, animated score ring, count-up numbers, skeleton loaders, reduced-motion support. *(Described from the project's README; not read line by line.)*
- **`public/sw.js`**: the service worker that receives **web push** notifications.

## 6.P Other small pieces
- **`apps/fixture-target`**: a pretend customer API with endpoints of different speeds (`/api/v1/products` ~10–30 ms, `/api/v1/orders` ~30–80 ms, `/api/v1/slow` ~300–600 ms, `/health`) so you can demo/test safely without hitting a real site.
- **`apps/worker/src/runner/k6ScriptGenerator.ts`**: turns a plan into a k6 script (ramp-up stage + sustained stage, per-step status checks, p95/p99/error-rate thresholds) — the legacy path.
- **`render.yaml` / `vercel.json`**: deployment configuration (API web service + worker background service on Render; web on Vercel).
- **`SECURITY.md`, `ARCHITECTURE.md`, `IDEA.md`, `inspection_report.md`**: project docs.


---

# PART 7 — Interview playbook

## 7.1 Your 30-second pitch
> "Ratecap is an application-readiness platform. A team registers an API, defines a bounded load-test plan, and a background worker runs the test safely and turns the measurements into a deterministic 0–100 readiness score with evidence-backed reports. I built it as a two-plane system: a control plane — React, Express and tRPC — and a separate execution worker, coordinated through a database queue with atomic leases. Safety is a core feature: SSRF protection, hard caps, a kill switch, and role-based access across organizations."

## 7.2 Your 2-minute walkthrough (say it in this order)
1. **Problem:** teams launch without knowing if their API can take traffic; existing tools are powerful but easy to misuse and give raw numbers, not a verdict.
2. **Solution:** bounded tests + explainable score + shareable evidence.
3. **Architecture:** control plane vs execution plane; the DB is the contract; why that makes workers scalable and crash-safe.
4. **A run's life:** create plan → approve → `POST /api/test-runs` → `202 queued` → worker atomically claims → N virtual users share a rate limiter → samples recorded → metrics → score → findings → notification → report/share link.
5. **Safety:** validation twice (API + worker), SSRF (URL + DNS + redirect checks), caps, kill switch, redaction, audit log.
6. **Scoring:** five weighted categories, the 5% error hard-cap, confidence level, versioned `mvp-1`.
7. **Reliability:** leases + renewals + retries; scheduler uses a unique occurrence key so it never runs twice.
8. **What you'd improve next:** (use Part 8 — showing you know the weak spots is a strength).

## 7.3 Likely questions — with answers

**Q1. Why separate the worker from the API?**
Load tests are long-running and CPU/network heavy; running them inside the API would slow or crash user-facing requests. Separation lets you scale workers independently, restart either side safely, and keeps the API fast (it only queues and returns `202`).

**Q2. How do you stop two workers running the same job?**
The claim is a single conditional database update: `SET status='starting' … WHERE id=? AND status='queued'`. Only one worker's update matches; the other gets no row and moves on.

**Q3. What happens if a worker dies mid-test?**
Each claim has a 60-second *lease* renewed every 15 seconds. If the worker dies, renewals stop, the lease expires, and `reclaimExpiredLeases` re-queues the job (up to 3 attempts, then marks it failed with an explanation).

**Q4. What is SSRF and how do you defend against it?**
It's tricking a server into calling internal addresses (like the cloud metadata IP `169.254.169.254`). Defenses: scheme/port allowlist, no credentials in URLs, DNS resolution with *all* returned IPs checked against private ranges (incl. IPv4-mapped IPv6), same-origin-only redirects with a hop limit, production-only enforcement of private-IP blocking, and re-checking at queue time and at scheduled-run time.

**Q5. How is the score calculated? Is any AI involved?**
No AI — it's a pure deterministic function: Reliability 30%, Latency 25%, Capacity 20%, Stability 15%, Hygiene 10%. Errors above 5% force the score down to at most 49. The result also has a confidence level based on sample size and duration. It's versioned (`mvp-1`) so formula changes don't silently rewrite history. *(If asked about adding AI: you plan AI-written analysis of a run as a layer **on top of** the deterministic score, not a replacement.)*

**Q6. What does p95 mean and why not use the average?**
p95 = 95% of requests were at least that fast. Averages hide the slow tail that real users feel; one very slow request barely moves the mean but wrecks p95/p99.

**Q7. How do you make sure the load generator doesn't overwhelm the target?**
Hard caps (users, duration, timeout, request count), a shared token-bucket rate limiter for total requests/second, per-request timeouts, response-size limits, an org concurrency quota, production confirmation, and the kill switch.

**Q8. How does authentication work?**
Random 32-byte session token in an HTTP-only cookie; only its SHA-256 hash is stored; sessions expire in 7 days; CSRF tokens for state-changing requests; passwords hashed with scrypt + salt; constant-time comparisons; lockout after repeated failures; timing-equalized responses for unknown emails.

**Q9. How does multi-tenancy/RBAC work?**
Users belong to organizations (owner/admin/member/tester) and projects (owner/editor/tester/viewer). A pure function `evaluatePermissions` converts roles into capability flags; tRPC middleware layers (signed in → onboarded → belongs to org → has capability) enforce them on every call.

**Q10. Why tRPC *and* REST?**
tRPC for most product features because the UI gets end-to-end type safety. REST for the execution lifecycle, where HTTP status codes (`202`, `428`, `429`, `503`) are part of the contract and the endpoints are easy to call from other tools.

**Q11. How do share links stay safe?**
The raw token is shown once; only its SHA-256 hash is stored. Links expire (default 7 days) and can be revoked instantly. A database leak would not reveal usable links.

**Q12. How do scheduled runs avoid duplicates?**
Each occurrence has a key `scheduleId:time`, protected by a unique index. Two servers racing → one insert wins. If a crash happens after the run was created, recovery links the existing run instead of creating another.

**Q13. Why re-validate at run time instead of only when the schedule was created?**
Rules change. An old schedule must not bypass newer limits, a revoked target, or an active kill switch.

**Q14. What is the "immutable envelope"?**
A frozen copy of the exact plan stored with each run, so results can always be interpreted against what was actually tested, even if the plan is edited later.

**Q15. How would you scale this?**
Run many workers (the atomic claim already supports it); replace DB polling with a real queue (BullMQ/SQS — the code comments say the engine and repositories wouldn't change); move the kill switch into shared storage (Redis/DB); add regional workers.

**Q16. How did you test it?**
There are unit/integration test files for scoring, safety, authorization, scheduling, policies, notifications, routers, and the worker engine (which runs against a local mock HTTP server). Run them with `npm test`.

**Q17. What was the hardest part?**
Pick one honestly, e.g. making scheduling crash-safe without duplicate load tests, or designing the safety layers so a security tool can't itself become an attack tool.

**Q18. Did you use AI tools to build it?** *(Prepare for this.)*
Be honest and confident: say which tools you used, then show you understand the design decisions in this guide and could change any part (e.g. "I could change the latency penalty from 50 to 40 points per 100% overshoot in `ScoringEngine.ts`"). Interviewers care far more that you can explain, debug and defend the system than who typed each line.

## 7.4 Three tiny "I can modify it" demos to memorize
1. **Change the scoring weights** → `packages/shared/src/constants.ts` (`CATEGORY_WEIGHTS`; keep the sum at 1.0).
2. **Tighten a safety cap** → `packages/shared/src/testExec/limits.ts` (e.g. `MAX_VIRTUAL_USERS`).
3. **Block another port** → `blockedInternalPorts` array in `urlSanitizer.ts`.

---

# PART 8 — Honest weak spots (say these *before* they're found; it signals maturity)

I found these while reading the code. Each one is a good "what I'd do next" answer.

1. **Header-based identity fallback.** In `context.ts`, `testExecution.ts` (`resolveAuth`) and `app.ts` (`resolveUserId`), a request that sends an `x-user-id` header is treated as that user (and in `context.ts` the user is even auto-created). The code labels it a dev convenience, and the web client's `api.ts` sends this header from `localStorage`. I did not see a guard restricting it to non-production. **Fix:** allow it only when `NODE_ENV !== "production"`, and rely solely on the signed-session cookie otherwise. This is the most important item.
2. **Default webhook secret.** `app.ts` falls back to `"whsec_test_secret_for_validation"` if `PAYMENT_WEBHOOK_SECRET` isn't set. **Fix:** refuse to start (or reject the route) when the secret is missing in production.
3. **Kill switch is per-process memory.** With more than one API instance, it must be activated on each. **Fix:** persist it in the database or Redis.
4. **Two execution paths.** A legacy k6-style path (which produces the full `mvp-1` score and findings) and the newer server-side engine (which produces threshold pass/fail results). In the code I searched, `calculateReadinessScore` is only called from `WorkerCallbackClient` (the legacy path). **Check/fix:** confirm server-side runs also get a 0–100 score, or unify both paths.
5. **Two sets of limits.** `SAFETY_CAPS` (100 users / 600 s) vs `TEST_EXEC_LIMITS` (50 users / 300 s). **Fix:** one source of truth.
6. **Scoring gaps.** *Readiness hygiene* is a constant 100. *Stability* uses only timeouts, although the README also mentions response-time variance. **Fix:** implement a real health check and a variance metric, then bump the version to `mvp-2`.
7. **Live progress is approximate.** Per-second counters are only filled in after the engine finishes (the code comment says so). **Fix:** have the engine update a shared counter as samples arrive.
8. **DNS re-resolution gap (advanced).** The DNS safety check happens at queue time; `fetch` resolves the name again when it runs, so a hostile DNS server could change its answer in between ("DNS rebinding"). **Fix:** resolve once, then connect to that vetted IP.
9. **Repo hygiene.** SQLite journal files (`apps/worker/proofscale.sqlite-wal`, `-shm`) are committed; they should be in `.gitignore`. Internal package names still say `proofscale` while the product brand is Ratecap.
10. **Approximate quota check.** The concurrency quota counts the latest 100 runs per project; fine for now, but a dedicated counter query would be exact.
11. **Billing code exists.** There is a payment-webhook endpoint and a `billing` router in the repo. Be ready to say clearly whether that is live or scaffolding.

---

# PART 9 — Run it yourself (so you can demo)

Requirements: Node.js 20+ and npm 10+.

```bash
git clone https://github.com/kotaprasad15/ProofScale.git
cd ProofScale
npm install
npm run db:seed          # optional: demo data (tables also auto-create on startup)
npm run dev              # starts everything
# or four terminals:
npm run dev:fixture      # fake target API   http://localhost:4000
npm run dev:server       # API               http://localhost:3001
npm run dev:worker       # background worker
npm run dev:web          # website           http://localhost:3000
```

**Demo script (3 minutes):**
1. Open the site, sign in / use the seeded account.
2. Register target `http://localhost:4000` (plain HTTP is allowed for localhost only).
3. Build a plan: `GET /api/v1/products`, `POST /api/v1/orders`, `GET /api/v1/slow`; 5 users, 30 s, max 20 RPS; thresholds p95 ≤ 500 ms, errors ≤ 1%.
4. Approve it → Run → watch the live monitor.
5. Open the report; show the latency numbers and the threshold checks.
6. Re-run including the slow endpoint to show a degraded result; mention the 5% error cap.
7. Create a share link, then revoke it.

Run the tests: `npm test`. Build everything: `npm run build`.

---

# PART 10 — One-page cheat sheet

| Topic | One line to remember |
|---|---|
| Architecture | Control plane (UI+API) ↔ **database queue** ↔ execution plane (worker) |
| Atomic claim | `UPDATE … WHERE status='queued'` — only one worker wins |
| Lease | 60 s, renewed every 15 s, 3 attempts, then fail |
| Rate limit | Shared **token bucket** across all virtual users |
| Safety | Validate on API **and** worker; SSRF = URL + DNS + redirect checks; kill switch; caps |
| Score | 30 / 25 / 20 / 15 / 10; >5% errors ⇒ max 49; confidence by sample size |
| Percentile | p95 = 95% of requests were this fast or faster |
| Auth | HTTP-only cookie, hashed token, CSRF, scrypt, constant-time compare |
| Sharing | Random token → store SHA-256 only → expiry + revoke |
| Scheduler | Unique `occurrence_key` ⇒ no duplicate runs, crash-safe |
| Be honest about | header-identity fallback, per-process kill switch, two engines, constant hygiene score |

*Generated from a reading of the repository at https://github.com/kotaprasad15/ProofScale (master). Re-check specific details against the code before quoting exact numbers in an interview.*
