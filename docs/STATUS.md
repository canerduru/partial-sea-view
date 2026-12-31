# Partial Sea View — Status

## Done
- **M0 (`578a56e`)**: Git repo, Vite/TS/Vitest/Playwright scaffold, pure 60 Hz sim, standalone/noop adapters, `?perf` overlay.
- **M1 (`14dfe60`, `86e8b0e`, `605523b`)**: Full grey blockout (`blockout.glb`, 9,279 tris, zero Blender warnings), 32x20 breakable wall, gravity-aware support collapse, Rapier debris pool, foreground/hole raycast occlusion, 9 logic bugs resolved, and layout locked in `docs/LAYOUT.md`.
- **M2 (`745a07e`, `2534c16`, `b0716c7`)**: Feel, Web Audio sound, scrap economy, 4-tier `FOR SALE`, Rıza's Hardware (3 tools + 2 passives), weak spots, 3 contractor surprises, evening sunset + tea glass endings, 50-seed balance bots, and ray-projected exact tool-head targeting (`0.8–7.6 px` on `(4, 15)`).
- **M3 (analytics, privacy consent, privacy page, `?debug=events`, `docs/ANALYTICS.md`)**:
  - Installed `posthog-js` (MIT) and logged in `docs/CREDITS.md`; added `.env.example` (no real keys committed).
  - Implemented `src/analytics/types.ts`, `noop.ts`, `sessionTracker.ts` (1-second FPS buckets, milestone dedupe, single `session_end`), and lazy `posthog.ts`:
    - Dynamic `import('posthog-js')` called strictly after `game_ready` (first hit possible). Code-split cleanly into its own lazy chunk (`dist/assets/module-*.js`: `346.22 kB` raw / `118.32 kB` gzip).
    - `cookieless_mode: 'on_reject'` on standalone `'web'`, `'always'` + `person_profiles: 'never'` on portals (`itch`, `crazygames`).
    - Zero browser storage written unless player explicitly chooses **Yes** (`'granted'`). Starting to hit the wall before choosing sets implicit **No** (`'denied'`, cookieless).
    - `new_or_returning` included ONLY when `consent === 'granted'`.
    - Local dev, `?internal=1`, `navigator.webdriver`, and blank key send zero network requests (`local_only`).
  - Added standalone bilingual draft `public/privacy.html` (zero external requests, zero JS).
  - Added `docs/ANALYTICS.md` (click-by-click PostHog Cloud EU setup, mandatory cookieless server hash mode setting, 1 dashboard spec, Go/Stop table).
  - Added non-blocking consent bar (`Yes`/`No` equal >= 44 px buttons + `Privacy` link), settings `Stats On/Off` toggle, `?debug=events` live overlay (`src/ui/debugEvents.ts`), and `window` `error`/`unhandledrejection`/`visibilitychange`/`pagehide` hooks.
  - Polished mobile `390x844` top-right controls wrapping (`max-width: 54vw`) so buttons no longer overlap the `Sea View` panel.
  - **Verified**:
    - `npm run typecheck` passed (`tsc --noEmit`).
    - `npm test` passed (`20/20` Vitest tests across `wall`, `economy`, `sim`, `analytics`, and `bots`).
    - `npm run build:web` passed in 285 ms: initial critical JS `1,852.71 kB` gzip + `blockout.glb` `90.4 kB` gzip (~`1.94 MB` before first hit; lazy PostHog chunk `118.32 kB` gzip loaded only after ready). `public/privacy.html` `5.4 kB`.
    - `npm run test:e2e` passed (`5/5` Playwright Chromium tests): `privacy.html` HTTP 200, consent bar + implicit No on first hit + `?debug=events` + `Stats` toggle, blocked PostHog + throwing `localStorage` full resilience, desktop M2 full 0->100% loop (`dist=4.7px` top-left hammer tip), and mobile `390x844` (`4.7s`). Zero console errors or warnings.
    - Visually inspected `m3-consent.png`, `m3-debug-events.png`, and updated `m2-mobile.png`.

### 50-Seed Bot Balance Table

Before tuning (`CELL_HP 3/5/12/16`, `CELL_SCRAP 3/5/12/16`, costs `90/160/340/780`):
| Bot | Runs | Stuck | Med 25% | Med 50% | Med 100% | Min–Max 100% | Avg Scrap | Unused |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| greedy | 50 | 0 | 26.8s | 40.8s | 72.2s | 58–82s | 15324/1370 | none |
| random | 50 | 0 | 220.3s | 232.3s | 257.5s | 199–282s | 8921/1370 | none |
| slow | 50 | 0 | 281.4s | 296.0s | 327.6s | 230–363s | 8944/1370 | none |

After tuning pass 2 (`CELL_HP 3/5/13/18`, `CELL_SCRAP 2/3/8/10`, costs `160/380/680/1450`, `WEAK_SPOT 1.45x / 1.75x`):
| Bot | Runs | Stuck | Med 25% | Med 50% | Med 100% | Min–Max 100% | Avg Scrap | Unused |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| greedy | 50 | 0 | 54.5s | 81.8s | 147.5s | 113–173s | 11696/2670 | none |
| random | 50 | 0 | 158.7s | 200.3s | 273.5s | 219–312s | 5264/2670 | none |
| slow | 50 | 0 | 194.4s | 253.1s | 351.7s | 301–391s | 5263/2670 | none |

## Next
- Let Caner test `http://127.0.0.1:5173/?debug=events` and `http://127.0.0.1:5173/privacy.html` locally (and optionally connect a PostHog Cloud EU key in `.env.local` using `docs/ANALYTICS.md`).
- After OK: begin **M4** (grey playtest with 5–10 real people, record where each quits and why), then **M5** (Blender art dressing, baked light, sea shader, one asset at a time).

## Known Problems
- Headless Chromium FPS numbers are software-rendered (SwiftShader) and are not valid real-device benchmarks.
- WebKit E2E and real-device performance (Mac and phone) have not been tested yet.
- Audio playback is verified by code/API safety; human ear tuning of volumes/frequencies is needed during Caner's live playtest.
- In M2 the gulet had already sailed past the opening in `m2-100pct.png` (it wraps cleanly behind the wings); optionally lock/spawn a fresh gulet pass when `ending_reached` fires during polish.
- Cloudflare deploy is intentionally deferred per Caner's request.

## Decisions
- Keep all geometry strictly greyscale through M4 playtest (except warm golden-amber evening light + subtle tea glass accent at 100% and subtle amber weak-spot ring) until Caner approves fun and starts M5 Blender art.
- Limit Rıza's Hardware strictly to 3 tools and 2 passives per `PROMPT.md`.
- Incorporate 3 `@gognaa` ideas cleanly: frontier weak spots, collapse/tool power spikes, and 3 hidden contractor surprises (2 styrofoam pockets + 1 copper pipe).
- All third-party dependencies remain logged in `docs/CREDITS.md`; zero external audio/texture files added in M2.
