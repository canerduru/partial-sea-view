# Partial Sea View — Status

## Done
- Initialized local Git repository on `main` with `.gitignore` (excludes `reference/`, `node_modules/`, `dist/`, test artifacts, and env files).
- Configured Vite (`v8.4.6`, relative `--base=./`), TypeScript strict (`noUncheckedIndexedAccess`), Vitest (`v5.1.2`), and Playwright (`@playwright/test`).
- Created full module skeleton: `src/sim/`, `src/render/`, `src/input/`, `src/ui/`, `src/audio/`, `src/platform/`, `src/analytics/`.
- Built pure, deterministic 60 Hz simulation loop (`src/sim/sim.ts`, `src/sim/rng.ts`, `src/sim/balance.ts`) with no three.js or DOM imports.
- Built WebGL2 renderer (`src/render/renderer.ts`) displaying a grey blockout box on a blue Aegean sea with directional sun lighting, fogged horizon, and `?perf` overlay.
- Added standalone platform adapter with `try/catch` + in-memory storage fallback and noop analytics adapter.
- Logged all third-party libraries and licences in `docs/CREDITS.md`.
- Verified:
  - `npm run typecheck` passed (`tsc --noEmit`).
  - `npm test` passed (`4/4` unit tests: determinism, seed sensitivity, 60 Hz step timing, pure `src/sim/` boundary).
  - `npm run build:web` succeeded in 300 ms: `dist/index.html` 0.47 kB (0.30 kB gzip), `dist/assets/index-BHYXk5b6.css` 0.65 kB (0.41 kB gzip), `dist/assets/index-Db2R66NZ.js` 544.46 kB (135.15 kB gzip; `gzip -c` 133,788 bytes).
  - `npm run test:e2e` passed (`2/2` Chromium smoke tests: desktop `1280x720` and mobile `390x844`, clean console, zero page errors).
  - Measured in headless Chromium: `26` triangles, `3` draw calls (well within desktop 350k/150 and mobile 150k/80 budgets).
  - Visually inspected `test-results/m0-desktop.png` and `test-results/m0-mobile.png`.

## Next
- Wait for Caner's approval of M0 local build.
- Either guide Caner through free Cloudflare deployment (Workers Static Assets or Pages) so he can open a URL on his phone, or start M1 (full grey blockout via `tools/blender/blockout.py`, 32x20 breakable wall grid, support collapse, Rapier debris pool, sea view %).

## Known Problems
- Headless Chromium FPS numbers are software-rendered (SwiftShader) and are not valid hardware benchmarks.
- WebKit E2E and real-device performance (Mac and phone) have not been tested yet.
- Cloudflare deploy is intentionally deferred until Caner decides to set up the account.
- Vite prints a chunk-size warning (>500 kB raw) because `three` is bundled in the main chunk (135 kB gzipped). Acceptable for M0; monitor as Rapier and assets are added.

## Decisions
- Build M0 locally first; configure free Cloudflare Workers Static Assets (or Pages) afterwards per Caner's request.
- Hotel look direction follows `reference/target-look.png` (finished balconies with towels, curtains, ACs) with sharper, cleaner visuals planned for M5 after grey blockout approval in M1.
- `reference/` is kept locally as visual/geometric reference only and excluded from git.
- Stack: three.js (WebGL2), TypeScript strict, Vite, Vitest, Playwright, plain HTML/CSS HUD.
- Playwright `webServer` binds explicitly to `127.0.0.1` (`--host 127.0.0.1`) so preview readiness checks pass on macOS.
