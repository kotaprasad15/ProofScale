# BoardUI sources for Dashboard V2

Free components copied from https://www.boardui.com/r on 2026-12-07, under the included MIT license. `registry-manifest.json` records the source items and dependencies.

Local adaptations: relative imports for Vite; native anchor in Breadcrumb instead of Next.js Link; WaveDots behind the Spinner compatibility exports; no default sample statistics; controlled notification read actions; Button support for inline icon-only children and Ratecap press styles; V2-scoped CSS and Ratecap semantic token overrides. Dashboard V2 composes these actual components; charts continue to use Ratecap's existing Recharts dependency, with no Pro source.

`scripts/build-boardui.mjs` compiles Tailwind 4 separately and scopes all generated selectors to `.dashboard-v2`. Vite runs it automatically. It does not import the BoardUI global stylesheet into the existing application.
