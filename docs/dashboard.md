# Ratecap workspace

The signed-in workspace lives in `apps/web/src/app/`: five sections plus Settings.

| Section | Address | Contains |
|---|---|---|
| Overview | `/dashboard` | Latest verdict, targets board, items that need attention, recent runs |
| Targets | `/targets` | Targets with their permission status and latest score |
| Plans | `/plans`, `/plans/new` | Plans, the four-step test builder, and Schedules (`?view=schedules`) |
| Runs | `/runs` | Launcher, the selected live run, and every run |
| Reports | `/reports` | Reports, Compare (`?view=compare`) and Trends (`?view=trends`) |
| Settings | `/settings?section=…` | Account, notifications, alert rules, team, readiness policy, safety |

Old addresses redirect and keep their query strings and fragments: `/history` goes to Reports › Trends, `/schedules` to Plans › Schedules, `/organization` to Settings › Team, and `/projects` and `/dashboard-v2/…` to the matching current page. The route table is `src/lib/routes.ts`.

The kill switch appears in the run indicator for admins while a run is active, in Settings › Safety, and as a red banner on every page while it is on. It stops new and scheduled runs from starting; runs already in progress carry on.

Public pages live in `src/site/`. `/share/:token` shows a shared report without sending the viewer's session, and `/share/sample` shows the demo workspace's sample report.

Checks: `npm run typecheck`; `npm run build --workspace=apps/web`; `node node_modules/tsx/dist/cli.mjs --test apps/web/tests/*.test.ts`.
