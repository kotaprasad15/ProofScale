# Demo access

The regular /signin page always offers Org Owner and QA Tester demo buttons,
including in production builds. One click opens a populated sample workspace
with the existing dashboard, targets, plans, runs, reports, history and settings
screens. No account or password is needed.

Demo access is read-only and clearly labeled. Its data and identity stay in the
browser, independently of real authentication. Requests use a local sample
transport; unknown operations and mutations are blocked rather than forwarded
to the API. No load traffic is generated. The role survives a tab refresh.
Exit demo returns to sign-in and clears the demo session and query cache.
Normal sign-in continues using the existing backend authentication.

The npm run dev:demo launcher remains available for developers who want an
isolated local API and legacy fixture accounts. Public demo access does not
require that launcher, a running API, or demo environment flags.
