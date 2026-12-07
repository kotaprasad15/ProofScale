# Local demo accounts

Run `npm run dev:demo` from the repository root, then open
[the demo sign-in page](http://127.0.0.1:3000/signin).

The sign-in page provides two buttons:

| Account | Email | Access |
| --- | --- | --- |
| Org Owner | lead@acme.dev | Manage the demo workspace, targets, plans and reports |
| QA Tester | qa.tester@acme.dev | Run approved plans and view reports |

Both local fixture accounts use `Password123!Secure`. The buttons use the
existing sign-in API and preserve the normal role checks.

The launcher seeds `.local/ratecap-demo.sqlite` and starts the API and web app
with demo mode enabled. It does not connect to the database configured in `.env`.
The scheduler is disabled, and no load worker is started. Ports 3000 and 3001
must be available. Press Ctrl+C to stop the demo.

Demo buttons are restricted to the development demo mode and are excluded from
production builds.
