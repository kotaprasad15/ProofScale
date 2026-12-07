# Ratecap dashboard

The approved BoardUI dashboard is the only workspace UI at /dashboard and the existing feature routes. Old /dashboard-v2 links redirect to the standard routes, preserving query strings and fragments.

The desktop sidebar collapses to an icon rail using its header button. Its preference persists under ratecap_sidebar_collapsed. Mobile navigation uses an accessible menu sheet. Loaders use the Ratecap mark's three staggered blocks, with a static reduced-motion fallback.

The source folder retains its dashboard-v2 name to avoid unnecessary churn in the approved UI. Free MIT BoardUI sources and license are under its boardui folder. Charts use Recharts. scripts/build-boardui.mjs builds scoped Tailwind 4 styles; other pages retain Tailwind 3. Vite regenerates these styles automatically.

Auth, permissions, queries, polling and scoring remain in the existing feature views. Safety controls retain their existing permissions and hold confirmation.

Checks: npm run typecheck; npm run build --workspace=apps/web; node --test scripts/dashboard-v2-routing.test.mjs.
