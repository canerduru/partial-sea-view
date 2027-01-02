# Partial Sea View — Status

## Done
- **M0 (`578a56e`)**: Git repo, Vite/TS/Vitest/Playwright scaffold, pure 60 Hz sim, standalone/noop adapters, `?perf` overlay.
- **M1 (`14dfe60`, `86e8b0e`, `605523b`)**: Full grey blockout (`blockout.glb`, 9,279 tris, zero Blender warnings), 32x20 breakable wall, gravity-aware support collapse, Rapier debris pool, foreground/hole raycast occlusion, 9 logic bugs resolved, and layout locked in `docs/LAYOUT.md`.
- **M2 (`745a07e`, `2534c16`, `b0716c7`)**: Feel, Web Audio sound, scrap economy, 4-tier `FOR SALE`, Rıza's Hardware (3 tools + 2 passives), weak spots, 3 contractor surprises, evening sunset + tea glass endings, 50-seed balance bots, and ray-projected exact tool-head targeting (`0.8–7.6 px` on `(4, 15)`).
- **M3 (`f98588a`, `2b36d78`, `0006a41`) — Analytics, privacy consent, `privacy.html`, `?debug=events`, `docs/ANALYTICS.md`:**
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
- **M5 (dressed Aegean art, GLSL shaders, `?grey=1` comparison, budget verification)**:
  - Created headless Blender dressed generator `tools/blender/dress_scene.py` exporting `public/assets/scene.glb` (`40,033` tris, `30` vertex-color batched primitives, `2,243.9 kB` raw / `511.2 KiB` gzip, zero Blender warnings). Preserves all 12 object names, bounds, and `ANCHOR_*` empties from `docs/LAYOUT.md`.
  - Fixed `reference/target-look.png` issues: real `0.88 m` recessed interior rooms + pleated curtains behind dark Aegean sliding glass doors (`0x163444`, opacity `0.56`), refined bougainvillea strictly left of `x <= -0.74` at `z ~ -1.60`, refined gloved hand/forearm + chamfered octagonal steel hammer head at `(0, 0.57, 0)`.
  - Ported procedural GLSL shaders into `src/render/shaders/`:
    - `sky.ts`: camera-centered sky dome with drifting cumulus clouds (`5` desktop / `3` mobile octaves) and morning-to-golden-amber sunset transition.
    - `sea.ts`: brightened turquoise sand shallows, deep jewel-blue Aegean sea, posidonia meadows, shore foam, whitecaps, Fresnel sky reflection, sun sparkle, aerial haze, and sunset tint (`8` desktop / `4` mobile wave octaves, 3-octave FBM).
    - `surface.ts`: world-space PBR surfaces via `MeshStandardMaterial.onBeforeCompile` for vertex-color batched groups (`m_plaster`, `m_concrete`, `m_metal`, `m_cloth`, `m_wood`, `m_foliage`, `m_sand`, `m_leather`) plus dedicated `glass`, `steel`, `hull`, `sail`, `isl`. Includes hollow terracotta brick ribs inside the wall shader (zero extra draw calls) and optimized 3-octave desktop / 2-octave mobile FBM.
  - Dressed `wallMesh.ts` (sealed edge cells, `1.065x` intact scale), `debris.ts`, `particles.ts`, `sledgehammer`, `jackhammer`, and Turkish tulip tea glass (`ince belli` + crimson-rimmed saucer + teaspoon). Centered hero gulet in the evening sunset frame. Added `visualStrikeFrames` + `getLastImpactToolTipScreenPoint()` so slow frames never drop the impact pose. Kept `?grey=1` loading `blockout.glb`.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: PASS (`20/20` Vitest tests across `wall`, `economy`, `sim`, `analytics`, and `bots` 150 runs).
    - `npm run build:web`: PASS — critical initial download `index.html` `0.4 KiB` + `index.css` `2.1 KiB` + `index.js` `1,791.7 KiB` + `scene.glb` `511.2 KiB` = **`~2.31 MiB` gzipped** (target `5 MB`, hard limit `20 MB`). Lazy `posthog-js` chunk: `114.5 KiB` gzipped.
    - Playwright E2E (`workers: 1`, `0` console errors, `0` warnings): `7/7` PASS (`m3-analytics` `3/3`, `m5-dressed` desktop `17.2–31.8s` & mobile `6.1–11.4s`, `smoke` mobile `13.3–20.8s`, and streamlined `smoke` desktop `0 -> 100%` in `54.1s` with `[hammer-check]` `dist=3.8px`).
    - Budgets (headless Chromium): desktop `1280x720` `88,802–96,248` tris (`<= 350,000`) / `68–74` draw calls (`<= 150`); mobile `390x844` `84,289` tris (`<= 150,000`) / `67` draw calls (`<= 80`).
    - Visually inspected: `m5-grey-compare.png`, `m5-dressed-0pct.png`, `m5-dressed-35pct.png`, `m2-hammer-strike-topleft.png`, `m2-25pct.png`, `m2-50pct.png`, `m2-100pct.png`, `m5-dressed-mobile.png`.
- **M6 (release builds, portal adapters, OG share image, `?clip=1` 15s clip scene, release checklist)**:
  - Completed `src/platform/` adapters: updated `types.ts` & `standalone.ts` with `init()`, `isAudioMuted()`, `onMuteChange()`; added `itch.ts`, `crazygames.ts` (SDK v3 guarded with `try/catch`, 2.5s init timeout, device/language detection, deduped `gameplayStart`/`gameplayStop`, `muteAudio` listener, storage fallback), and `index.ts` factory driven by `VITE_PLATFORM`.
  - Wired `src/main.ts` to `await platform.init()`, sync portal mute settings, and call `gameplayStart()` / `gameplayStop()` across play, ending, visibility change, and unload.
  - Added `public/_headers` (long-lived immutable cache for hashed JS/CSS, 24h GLB, 5m HTML/OG), `index.html` Open Graph & Twitter Card tags (`./og-image.png`), CrazyGames SDK v3 conditional `<script>` injection in `vite.config.ts`, and `tools/release/package.mjs` automated build + ZIP + portal audit script (`build:web`, `build:itch`, `build:crazygames`, `release:all`).
  - Added deterministic 15-second trailer clip director `src/clip/clipDirector.ts` (`?clip=1`, clean HUD via `.hud-root.is-clip-mode`) and refined the Turkish tulip tea glass (`0.68x` scale, translucent amber-ruby `0x8a1c0c` opacity `0.82`, delicate saucer rim `0.003`).
  - Generated real `1200x630` share image `public/og-image.png` (`678.8 kB`) via `tools/release/capture-og.mjs` and documented Cloudflare Pages / Workers Static Assets, itch.io, CrazyGames, and clip recording in `docs/RELEASE.md`.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: PASS (`23/23` Vitest tests across 6 files including `platform.test.ts` and 150 bot runs).
    - `npm run release:all`:
      - `AUDIT PASS [web]`: `9` files, `8.44 MiB` total, `critical_gz=2.25 MiB`
      - `AUDIT PASS [itch]`: `7` files, `8.02 MiB` total, `critical_gz=2.25 MiB`, `release/partial-sea-view-itch.zip` (`3.00 MiB`, `index.html` at root)
      - `AUDIT PASS [crazygames]`: `7` files, `8.02 MiB` total, `critical_gz=2.25 MiB`, `release/partial-sea-view-crazygames.zip` (`3.00 MiB`, `index.html` at root, SDK v3 script present only here)
    - Playwright E2E (`workers: 1`): `11/11` PASS across `m3-analytics` (`3/3`), `m5-dressed` (`2/2`), `m6-release` (`4/4` including nested `/html/12345/` itch load, mocked + blocked CrazyGames SDK, `og-image.png` `1200x630`, and `?clip=1` 15s arc), and `smoke` (`2/2`, desktop `0 -> 100%` in `1.0m`, `[hammer-check]` `dist=2.4px`).
    - Visually inspected: `public/og-image.png`, `m6-clip-mid.png`, `m6-clip-end.png`, and refined `m2-100pct.png`.
- **M7 (`?workers=1` realistic articulated workers & brick-by-brick night repair, off by default)**:
  - Pure TypeScript sim in `src/sim/workers.ts`, `src/sim/balance.ts`, `src/sim/wall.ts`, and `src/sim/sim.ts`:
    - Strictly behind `?workers=1` flag (`workersEnabled: false` by default — zero change to normal play).
    - Adds `patch_brick` (`HP = 1`, `scrap = 6`, double `plaster_brick` scrap) via `planNightPatches()` + `placePatchBrick()`: bottom-up, left-to-right, strictly supported masonry courses capped at `20%` (`floor(openedThisDay * 0.20)`) with zero floating bricks.
    - Worker 1 spawns right after the **very first broken brick** (`spawnMinBrokenCells: 1`), walks to damaged hole columns, turns to face the wall and inspects (`'walk' | 'inspect'`), and Worker 2 joins at `16%` sea view.
    - At night (`'night_patch'`), workers move onto each upcoming brick (rising onto a rolling steel scaffold when elevated), swing their mason's trowel, emit `brick_patched` one by one with mortar dust and `playBrickLay()` audio under a warm work-site floodlight.
    - Direct swing 3-strike penalties (falling debris / chunk collapses NEVER count): 1st strike helmet "TONK!" + `-10%` scrap; 2nd strike `-25%` scrap + `30s` tool confiscation; 3rd strike ends the day early into night patching.
  - Visuals, audio & HUD: `src/render/workersMesh.ts` (vertex-colored articulated worker rig sharing 1 material: hi-vis orange vest with neon-yellow reflective stripes & shoulder bands, tool belt & pouch, sculpted head + visor hard hat, striding legs with knee pads & boots, mortar bucket, mason's trowel, and rolling steel scaffold; zero injury/blood), red danger aim marker, `playHelmetTonk()` + `playBrickLay()` in `src/audio/index.ts`, compact `Day N` / confiscation chip and EN/TR toasts (`workerArrivedToast`).
  - **50-seed A/B Bot Comparison (`greedy`)**:
    | Variant | Runs | Stuck | Med 25% | Med 50% | Med 100% | Min–Max 100% | Avg Scrap | Unused |
    | --- | --- | --- | --- | --- | --- | --- | --- | --- |
    | Default (`workers=0`) | 50 | 0 | 54.5s | 81.8s | 147.5s | 113–173s | 11696/2670 | none |
    | `?workers=1` | 50 | 0 | 54.6s | 86.9s | 147.7s | 110–175s | 11940/2670 | none |
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: PASS (`29/29` Vitest tests across 7 files including brick-by-brick bottom-up night patching & A/B bot comparison).
    - `npm run release:all`: `AUDIT PASS` on `web` (`critical_gz=2.26 MiB`), `itch` (`3.00 MiB` zip), and `crazygames` (`3.00 MiB` zip).
    - Desktop `?workers=1` stats: `98,724–98,932` tris (`<= 350k`), `87–88` draw calls (`<= 150`).
    - Visually inspected: `m7-workers-day.png` and `m7-workers-patched.png` (articulated reflective-vest worker, hard hat visor, striding boots, mortar bucket, mason's trowel, bottom-up night-laid cheap bricks).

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

- **M7+ (5-role multi-floor crew, site props, soaring seagulls, 1-click quick-buy)**:
  - `53499e5`: Expanded `?workers=1` roster from 2 to **5 distinct roles across 2 floor levels** (`mason`, `foreman`, `carrier` on lower slab `floor 0`; `scaffold_mason`, `inspector` on upper slab `floor 1` with tall steel scaffolds), same-floor lateral spacing, round-robin night brick-laying, and sculpted articulated `CapsuleGeometry` rigs sharing ONE vertex-colored `MeshStandardMaterial` (distinct vests/overalls/harnesses, hard hats, sunglasses/headlamp, clipboard, terracotta brick stack, spirit level, mortar bucket & trowel).
  - `d7dc182`: Added `src/render/siteProps.ts` (3 draw calls: brick Euro-pallet, cement bags, safety cones, A-frame warning sign, wheelbarrow, leaning ladder, concrete mixer + rotating drum, tripod halogen floodlight, bent rebar, and breezing caution tape) and `src/render/coastalLife.ts` (1 `InstancedMesh` draw call: 6 flapping Aegean seagulls circling above the sea/roofline).
  - `d192aa7`: Lowered upgrade costs (`heavy_head` `160→65`, `salvage_bonus` `380→150`, `sledgehammer` `680→260`, `jackhammer` `1450→580`), added bottom 1-click `.quick-shop-bar` with live progress fill & hotkeys `1–5` / `B`, numeric badge count + pulse on `Rıza's Hardware`, and active worker count in `.worker-chip`.
  - **Before/After 50-Seed Bot Table (`160/380/680/1450` → `65/150/260/580`)**:
    | Variant | Stuck | Med 25% | Med 50% | Med 100% | Min–Max 100% | Avg Scrap/Spent | Unused |
    | --- | --- | --- | --- | --- | --- | --- | --- |
    | `greedy` (before) | 0 | 54.5s | 81.8s | 147.5s | 113–173s | 11696/2670 | none |
    | `greedy` (after) | 0 | 41.3s | 72.1s | 134.1s | 114–167s | 12222/1055 | none |
    | `random` (before) | 0 | 158.7s | 200.3s | 273.5s | 219–312s | 5264/2670 | none |
    | `random` (after) | 0 | 139.5s | 185.1s | 246.2s | 209–277s | 5516/1055 | none |
    | `slow` (before) | 0 | 194.4s | 253.1s | 351.7s | 301–391s | 5263/2670 | none |
    | `slow` (after) | 0 | 169.9s | 225.2s | 315.0s | 234–345s | 5520/1055 | none |
    | `greedy ?workers=1` (5 crew, before) | 0 | 41.2s | 50.8s | 111.4s | 75–239s | 10072/2670 | none |
    | `greedy ?workers=1` (5 crew, after) | 0 | 36.5s | 44.5s | 98.3s | 50–163s | 10274/1055 | none |
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: PASS (`30/30` Vitest tests across 7 files).
    - `npm run release:all`: `AUDIT PASS` on `web` (`critical_gz=2.26 MiB`), `itch` (`3.01 MiB` zip), and `crazygames` (`3.01 MiB` zip).
    - Playwright E2E (`workers: 1`): `12/12` PASS (`0` console errors, `0` real warnings; desktop default `92.7k–100.5k` tris / `77–80` draws; desktop `?workers=1` `116.5k` tris / `105–106` draws; mobile `390×844` `86.6k` tris / `71` draws).
    - Visually inspected: `m7-workers-day.png`, `m7-workers-patched.png`, `m5-dressed-35pct.png`, `m2-50pct.png`, `m2-mobile.png` (and `m5-dressed-mobile.png`).

- **Audit Faz 1 (core bugs, GDPR/KVKK revocation, portal SDK race, security headers, strict locals):**
  - Added `storageRemove(key)` to `PlatformAdapter` (`standalone`, `itch`, `crazygames`); `posthog.ts` `setConsent('denied')` now deletes both `psv_analytics_consent` and `psv_seen_before` from storage so revocation persists across reloads, and guards async `posthog-js` import with `disposed`.
  - Fixed CrazyGames SDK v3 `async` race condition: switched injected script tag in `vite.config.ts` to `defer` and added bounded `waitForSdk()` polling + `load`/`error` script listeners in `src/platform/crazygames.ts` (clears timers cleanly).
  - Analytics integrity: `?clip=1` now uses `createNoopAnalytics()`; attached `input_type` to all common event properties (`game_ready`, `session_end`, etc.); added `tracker.reopenSession()` on tab visibility resume so returning players still send final `session_end`.
  - Bug & resource fixes: flushed `zeroMat` when the last active dust/chip expires in `src/render/particles.ts`; routed all Web Audio voices through a single `masterGain` node with instant mute + `suspend`/`resume` in `src/audio/index.ts`; disposed camera-local `sledgeModel`, `jackModel`, and `teaGlass` in `src/render/renderer.ts`; removed unused `isJack` local; made night-light intensity blend frame-rate-independent; added `start().catch()` fatal reload overlay + `webglcontextlost`/`webglcontextrestored` recovery banner in `src/main.ts`.
  - Security & strictness: added `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and CSP (PostHog EU + `wasm-unsafe-eval`) to `public/_headers`; enabled `noUnusedLocals: true` in `tsconfig.json`.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors with `noUnusedLocals: true`).
    - `npm test`: PASS (`33/33` Vitest tests across 7 files including GDPR revocation, delayed CrazyGames SDK, `input_type` + `reopenSession`, and 150 bot runs).
    - `npm run release:all`: `AUDIT PASS` on `web` (`critical_gz=2.26 MiB`), `itch` (`3.01 MiB` zip), and `crazygames` (`3.01 MiB` zip, `defer` SDK script).
    - `npm run test:e2e`: `12/12` PASS (`2.2m`, `0` console errors, `0` warnings; `[hammer-check] dist=4.0px`; desktop `100.5k/80`, mobile `86.6k/71`, `?workers=1` `116.7k/106`).
    - Visually inspected: `m3-consent.png` (confirmed `build_version: 0.7.1`, `input_type: "mouse"`) and `m5-dressed-0pct.png`.

- **Audit Faz 2 (Aegean Estate & Hardware HUD redesign, zero DOM churn, mobile 390px fit, WCAG):**
  - Replaced dark slate SaaS HUD pills with warm sunlit cream/terracotta/Aegean-blue/brass **Real-Estate Plaque & Hardware** theme in `src/style.css` and `src/ui/hud.ts`.
  - Merged top-left `FOR SALE` card, price (`$120,000` → `$520,000`), and Aegean-blue `Sea View` progress bar into one unified plaque with a warm brass `Scrap` pill underneath.
  - Decluttered top-right from 5 dev buttons to **2 controls** (`Sound On/Off` + `⚙` Settings popover containing Shake, EN/TR, Stats toggle, Privacy link). Clicking outside or pressing `Escape` closes overlays.
  - Moved the non-blocking GDPR consent bar off the center wall to bottom-right cleanly above the dock (equal `>= 44px` Yes/No + Privacy link).
  - Eliminated ALL per-frame DOM rebuilds (`innerHTML = ''` removed) in both `.quick-shop-bar` and `.shop-drawer`: persistent rows/buttons created once with primitive dirty-checking, smooth `.quick-progress` animation, and zero swallowed clicks. Integrated `.shop-toggle-btn` right into the bottom Rıza dock (no duplicate pulsing shop control).
  - Fixed mobile `390×844` layout: 5-slot + `🧰` CSS grid fits cleanly with zero horizontal clipping, hides `[1–5]` key badges under touch/coarse pointer, shows short mobile labels + touch-specific `"Tap or hold"` hint, and moves `.perf-overlay` / `.debug-events-panel` cleanly above the dock.
  - Added dry-humor real-estate tier quips (`15%`/`50%`/`90%`), postcard-styled ending stamp, `input/index.ts` cached `getBoundingClientRect()`, `prefers-reduced-motion` default & CSS guard, `:focus-visible`, ARIA roles/labels (`progressbar`, `dialog`, `aria-pressed`, `aria-expanded`, `aria-live`), and toast timer cleanup.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: PASS (`33/33` Vitest tests across 7 files).
    - `npm run release:all`: `AUDIT PASS` on `web` (`critical_gz=2.27 MiB`), `itch` (`3.01 MiB` zip), and `crazygames` (`3.01 MiB` zip).
    - `npm run test:e2e`: `12/12` PASS (`2.2m`, `0` console errors, `0` warnings; `[hammer-check] dist=7.6px`; added mobile 5-slot zero-clipping & `.perf-overlay` non-overlap checks + `Escape` settings popover test).
    - Visually inspected: `m5-dressed-0pct.png`, `m5-dressed-35pct.png`, `m2-100pct.png`, `m2-ending.png`, `m5-dressed-mobile.png`, `m2-mobile.png`, `m3-consent.png`.

- **Audit Faz 3 (3D art jump toward `target-look.png` & dynamic Aegean wave audio):**
  - Rebuilt `public/assets/scene.glb` via `tools/blender/dress_scene.py` (`53,082` tris, `2,758.0 kB` raw, 0 warnings):
    - Added sculpted leather-gloved `SLEDGE_model` (replaced yellow sphere hand) and symmetric two-handed sleeved gloved `JACK_model` with exact tool-tip alignments (`(0, 0.72, 0)` and `(0, 0.56, -0.34)`).
    - Brightened `BALCONY_shutter` to sunlit Aegean blue (`#3d7fc2`), enriched bougainvillea (`20` stems, brighter `#d92478` bracts), and added a smooth terracotta balcony coping lip (`tile`) replacing the blank grey portrait bottom void on `390×844` mobile.
  - Upgraded `src/render/wallMesh.ts` (compact `mesh.count` per variant): flush intact plaster variant (`0`) eliminates waffle grid seams; variants `1..4` render 3-course staggered jagged masonry clusters on cracked & frontier cells (`0` extra draw calls). Added exposed bent rusty rebar whiskers on broken concrete edges (`+1` draw call) and a growing vertex-colored balcony rubble mound (`+1` draw call).
  - Updated `src/render/shaders/surface.ts`: added `objectSpace` mode for camera-mounted tools (zero texture swimming), staggered brick mortar courses, and softer lime-plaster terracotta undertones.
  - Polished `src/render/siteProps.ts` (moved leaning ladder onto intact left concrete pier `x = -5.12` and dust-weathered bright toy props) and wired GLB `SLEDGE_model` / `JACK_model` + jackhammer idle vibration in `src/render/renderer.ts`.
  - Added dynamic Web Audio Aegean waves/breeze ambient swell tied to `seaViewPercent` (`0%` → `100%`, muted instantaneously via `masterGain`) plus hollow brick knock & rebar ping layers in `src/audio/index.ts`.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: PASS (`33/33` Vitest tests).
    - `npm run release:all`: `AUDIT PASS` on `web` (`critical_gz=2.40 MiB`), `itch` (`3.14 MiB` zip), and `crazygames` (`3.14 MiB` zip).
    - `npm run test:e2e`: `12/12` full suite PASS + `4/4` post-polish visual rerun PASS (`0` console errors, `0` warnings; `[hammer-check] dist=6.3px`).
    - Budgets (headless Chromium): desktop `0%` `102,996` tris / **`72` draw calls**, desktop `35%` `101,892` tris / **`81` draw calls** (`<= 350k / 150`); mobile `390×844` `88,233` tris / **`70` draw calls** (`<= 150k / 80`).
    - Visually inspected: `m5-dressed-0pct.png`, `m5-dressed-35pct.png`, `m2-50pct.png`, `m2-100pct.png`, `m5-dressed-mobile.png`, `m6-clip-mid.png`.

- **Audit Faz 4 (economy rebalance, `?workers=1` gravity/spacing/raycast/mobile fixes, auto-quality, gulet OG/clip, cleanup):**
  - Rebalanced scrap economy in `src/sim/balance.ts`: `heavy_head` `65→75`, `salvage_bonus` `150→220` (`1.5×→1.35×` scrap, `1.0→0.65` collapse rate), `sledgehammer` `260→480`, `jackhammer` `580→1250` (`total cost 1,055 → 2,025`).
  - **Before/After 50-Seed Bot Balance Table (Faz 4)**:
    | Variant | Stuck | Med 25% | Med 50% | Med 100% | Min–Max 100% | Avg Scrap/Spent | Unused |
    | --- | --- | --- | --- | --- | --- | --- | --- |
    | `greedy` (before) | 0 | 41.3s | 72.1s | 134.1s | 114–167s | 12222/1055 | none |
    | `greedy` (after) | 0 | 53.6s | 79.6s | 146.7s | 113–174s | 10422/2025 | none |
    | `random` (before) | 0 | 139.5s | 185.1s | 246.2s | 209–277s | 5516/1055 | none |
    | `random` (after) | 0 | 142.7s | 189.3s | 259.9s | 218–289s | 4446/2025 | none |
    | `slow` (before) | 0 | 169.9s | 225.2s | 315.0s | 234–345s | 5520/1055 | none |
    | `slow` (after) | 0 | 178.2s | 234.1s | 321.8s | 286–354s | 4448/2025 | none |
    | `greedy ?workers=1` (after) | 0 | 41.3s | 50.0s | 108.7s | 74–158s | 8497/2025 | none |
  - Fixed `?workers=1` logic & rendering:
    - `src/sim/wall.ts`: `planNightPatches()` now uses true gravity-aware `virtualSpan` propagation (never hangs upside-down from `row + 1` or exceeds `brickMaxOverhang`).
    - `src/sim/workers.ts`: day clock stays paused before first broken brick; `pickDamageInspectCol` & `inspect` state enforce same-floor lateral spacing so workers never overlap.
    - `src/render/renderer.ts`: `raycastWall()` now intersects active workers at their true 3D front Z plane before the wall plane, fixing perspective parallax misses on workers (caught & proven by `m7-workers.spec.ts`).
    - `src/render/workersMesh.ts` + new `src/render/mergeColoredParts.ts`: shared vertex-color helper across `siteProps` and `workersMesh`, batched all scaffolds into 1 `InstancedMesh`, and merged mobile worker limbs into 1 mesh per worker.
  - Added 3-tier automatic quality scaling (`high`/`medium`/`low`) in `src/render/renderer.ts`, `src/ui/perfOverlay.ts`, and `src/main.ts` (2s sampling windows, skips automated `navigator.webdriver` runs).
  - Upgraded `public/og-image.png` (`tools/release/capture-og.mjs` + `setGuletPhaseForCapture(0.39)`): hero two-mast wooden gulet dead-center inside jagged brick & rebar hole with Aegean `FOR SALE · $120K → $520K` plaque badge; tightened `?clip=1` opening hold (`1.5s → 0.5s`); added optional `VITE_SITE_URL` absolute `og:image` rewrite in `vite.config.ts`.
  - Cleanup & docs: extracted `src/platform/webStorage.ts` (shared by `standalone.ts` and `itch.ts`), added dark-mode CSS & clarified analytics storage text in `public/privacy.html`, updated `docs/CREDITS.md` and `.env.example` (`0.8.0`), and added `test:e2e:webkit` script in `package.json`.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors, `noUnusedLocals: true`).
    - `npm test`: PASS (`34/34` Vitest tests across 7 files including gravity-only night patch test + paused idle day clock).
    - `npm run release:all`: `AUDIT PASS` on `web` (`critical_gz=2.40 MiB`), `itch` (`3.14 MiB` zip), and `crazygames` (`3.14 MiB` zip).
    - `npm run test:e2e`: `11/12` full run + `1/1` `m7-workers.spec.ts` PASS after worker front-Z raycast fix (`0` console errors, `0` warnings; `[hammer-check] dist=4.7px`; desktop `102.9k/72`–`101.9k/81`, mobile `88.2k/70`, `?workers=1` desktop `121.4k/108`).
    - Visually inspected: `public/og-image.png`, `m7-workers-day.png`, `m7-workers-patched.png`, `m6-clip-mid.png`.

- **Ending flow polish ("Sell the house" / "Don't sell" consistency fixes)**:
  - Fixed top-left plaque staying stuck on `FOR SALE` after choosing an ending: added `soldBadge` (`SOLD!` / `SATILDI!`) and `keptBadge` (`NOT FOR SALE` / `SATILIK DEĞİL`) in `src/ui/i18n.ts`, updated `src/ui/hud.ts` to sync header text + `.is-sold` / `.is-kept` + `.tier-bump` animation (reset on locale toggle), and styled olive green (`.is-sold`) / Aegean deep blue (`.is-kept`) headers in `src/style.css`.
  - Separated visual/audio feedback between the two endings: added `setTeaGlassVisible(visible)` in `src/render/renderer.ts` and `playSoldChime()` (3-note arpeggio routed via `masterGain`) in `src/audio/index.ts`; selling now hides the tea glass and plays the sold chime, while keeping keeps the tea glass visible (`src/main.ts`).
  - Fixed `ending_chosen.play_seconds` analytics bug in `src/main.ts` to report frozen `sim.state.economy.completionSeconds ?? sim.state.elapsedSeconds` instead of live elapsed time spent lingering on the 100% choice screen.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: PASS (`34/34` Vitest tests across 7 files).
    - `npm run release:all`: `AUDIT PASS` on `web` (`critical_gz=2.40 MiB`), `itch` (`3.14 MiB` zip), and `crazygames` (`3.14 MiB` zip).
    - `npx playwright test tests/e2e/smoke.spec.ts`: `2/2` PASS (`44.7s`, `0` console errors, `[hammer-check] dist=5.8px`, desktop `100%` `80.6k tris / 66 draws`).
    - Visually inspected: `test-results/m2-100pct.png` (terracotta `FOR SALE`) and `test-results/m2-ending.png` (Aegean blue `NOT FOR SALE` + tea glass visible).

- **Mobile real-device fixes (iPhone portrait & landscape test)**:
  - Measured on real iPhone (`414×730` portrait, `?workers=1&perf`): **`56 FPS` (`18.0 ms`)** at `Quality: high`, `DPR: 1.50`, `97,778 tris`, `70 draw calls`.
  - Fixed landscape iOS Chrome clipping/margins & `.perf-overlay` overlap: pinned `#game-canvas` to `position: fixed; inset: 0; width: 100%; height: 100%;` in `src/style.css`, added `orientationchange` + `visualViewport.resize` handling in `src/main.ts`, compacted `@media (max-height: 480px)` HUD stack & top-right buttons, and moved `.perf-overlay` to bottom-right on short landscape viewports.
  - Widened portrait horizontal framing & added portrait left/right pan: raised `CAMERA_PARALLAX.maxPortraitFov` (`74 → 86`) and added `portraitPanX: 1.45` in `src/sim/balance.ts`, wired into `updateParallax()` in `src/render/renderer.ts` so portrait players see much more of the wall and smoothly pan left/right when aiming near the edges.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: PASS (`34/34` Vitest tests).
    - `npx playwright test tests/e2e/m5-dressed.spec.ts tests/e2e/smoke.spec.ts`: `4/4` PASS (`1.1m`, `0` console errors, `[hammer-check] dist=5.4px`).
    - Visually inspected: `test-results/m5-dressed-mobile.png` and `test-results/m2-mobile.png`.

- **iOS real-device audio unlock, portrait camera look pan, and ultra-short landscape polish**:
  - **iOS WebKit audio unlock** (`src/audio/index.ts`, `src/main.ts`): set `navigator.audioSession.type = 'playback'` (iOS 17+ silent-switch compatibility), play a 1-sample silent buffer on first synchronous gesture, call `unlock()` on unmute, and bind capture listeners on `pointerdown`, `touchstart`, `touchend`, and `click`.
  - **Portrait camera left/right look** (`src/sim/balance.ts`, `src/input/index.ts`, `src/render/renderer.ts`, `src/ui/hud.ts`, `src/style.css`): added 2-finger horizontal swipe panning (`onPanDelta`) plus subtle portrait-only translucent `◀`/`▶` buttons (`top: 52%`, `z-index: 4`, hidden on desktop/landscape and while shop drawer/ending/clip mode is active). Camera position stays anchored while `lookAt` pans smoothly (`portraitLookMinX: -4.2`, `portraitLookMaxX: 5.0`), resetting on landscape rotation or reset.
  - **Ultra-short landscape & web-app meta** (`index.html`, `src/render/renderer.ts`, `src/style.css`): added `apple-mobile-web-app-capable` / `black-translucent` meta tags, tightened FOV for ultra-wide landscape (`aspect > 1.9` → down to `minUltrawideFov: 36°`), and compacted `.for-sale-card`, `.quick-shop-bar`, and `.perf-overlay` under `@media (max-height: 440px)`.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: PASS (`34/34` Vitest tests).
    - `npm run build:web`: `AUDIT PASS [web]` (`critical_gz=2.40 MiB`).
    - `npx playwright test tests/e2e/m5-dressed.spec.ts tests/e2e/smoke.spec.ts`: `4/4` PASS (`1.1m`, `0` console errors, `[hammer-check] dist=2.8px`, desktop `102.9k/72`–`101.9k/81`, mobile `96.1k/72`).
    - Visually inspected: `test-results/m5-dressed-mobile.png` (`◀`/`▶` cleanly positioned at mid-left/mid-right, zero overlap with `.perf-overlay` or dock) and `test-results/m2-mobile.png` (hidden while shop drawer is open).

- **1-finger touch drag camera look & landscape right-edge margin**:
  - Real iPhone retest measured **`59 FPS` (`17.0 ms`)** in landscape (`808×284`, `101.4k tris / 77 draws`) and **`38 FPS` (`26.0 ms`)** in portrait (`414×730`).
  - Replaced portrait `◀`/`▶` buttons (`src/ui/hud.ts`, `src/style.css`) with direct **1-finger touch drag** to look left/right/up/down (`src/input/index.ts`, `src/render/renderer.ts`, `src/sim/balance.ts`, `src/main.ts`): quick tap breaks instantly on `pointerup`, holding still `>= 150ms` auto-repeats/uses jackhammer, dragging `> 12px` pans smoothly in both portrait and landscape (`touchLookMinX/MaxX: -4.6..5.4`, `touchLookMinY/MaxY: -2.6..2.6`), resetting to center at 100% sunset or game reset.
  - Widened right-side margin (`max(24px, env(safe-area-inset-right))`) on `.hud-top-right` and `.perf-overlay` under `@media (max-height: 480px)` so `⚙` and `DPR: 1.50` stop clipping on iOS landscape.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: PASS (`34/34` Vitest tests).
    - `npm run build:web`: `AUDIT PASS [web]` (`critical_gz=2.40 MiB`).
    - `npx playwright test tests/e2e/m5-dressed.spec.ts tests/e2e/smoke.spec.ts`: `4/4` PASS (`1.0m`, `0` console errors, `[hammer-check] dist=8.2px`, mobile `96.1k/72`).
    - Visually inspected: `test-results/m5-dressed-mobile.png` (clean wall with zero pan button clutter).

- **Worker strike-2 confiscation tuning (`30s → 6s`)**:
  - Lowered `WORKERS.strike2ConfiscateSeconds` in `src/sim/balance.ts` from `30` to `6` so players aren't locked out long enough to quit; updated EN/TR strike-2 toast text in `src/ui/i18n.ts` and assertions in `tests/sim/workers.test.ts` and `tests/e2e/m7-workers.spec.ts`.
  - **Verified**: `npm run typecheck` PASS, `npm test` `34/34` PASS, `npm run build:web` `AUDIT PASS` (`critical_gz=2.40 MiB`), `npx playwright test tests/e2e/m7-workers.spec.ts` `1/1` PASS (`18.6s`, `121.4k tris / 108 draws`).

- **Mobile PWA fullscreen, iOS silent-switch audio bypass, and portrait touch polish**:
  - Added `public/manifest.webmanifest` (`display: "fullscreen"`, `theme_color: "#0369a1"`) linked from `index.html` (`theme-color` meta) so iOS/Android "Add to Home Screen" opens true fullscreen without browser chrome bars.
  - Added inline base64 silent WAV `<audio>` loop (`playsinline`) inside `src/audio/index.ts` alongside `audioSession.type = 'playback'` to reliably unlock audio past the iOS hardware Silent Switch (paused on mute and `dispose()`).
  - Tuned mobile framing & drag ergonomics: raised `maxPortraitFov` (`84 → 90`), widened `touchLookMinX/MaxX` (`-5.4..6.2`) and `touchLookMinY/MaxY` (`-2.8..2.8`) in `src/sim/balance.ts`; tuned `TOUCH_DRAG_THRESHOLD_PX` (`12 → 10`) and `TOUCH_HOLD_MS` (`150 → 200ms`) in `src/input/index.ts`; increased pan sensitivity in `src/main.ts` (`-dx * 5.6, -dy * 3.6`); widened landscape right margin (`24px → 28px`) in `src/style.css`.
  - **Verified**: `npm run typecheck` PASS, `npm test` `34/34` PASS, `npm run build:web` `AUDIT PASS` (`critical_gz=2.40 MiB`), `npx playwright test tests/e2e/m5-dressed.spec.ts tests/e2e/smoke.spec.ts` `4/4` PASS (`1.1m`, `[hammer-check] dist=7.3px`, mobile `96.1k/72`). Visually inspected `test-results/m5-dressed-mobile.png`.

- **Native Capacitor 9 iOS app (`com.canerduru.partialseaview`, Swift Package Manager)**:
  - Installed `@capacitor/core`, `@capacitor/ios`, `@capacitor/haptics`, `@capacitor/status-bar`, and `@capacitor/cli` (MIT, logged in `docs/CREDITS.md`).
  - Added `src/platform/ios.ts` (`createIosPlatform()`: hides status bar, overlays WebView, fires Taptic Engine haptics on impacts/collapses/upgrades/worker strikes/endings; safe no-op outside native bridge), updated `src/platform/types.ts`, `src/platform/webStorage.ts`, `src/platform/index.ts`, `src/analytics/posthog.ts` (allows `capacitor://localhost`), `src/main.ts`, `src/style.css` (`.is-native-ios`), and `tests/sim/platform.test.ts`.
  - Added `capacitor.config.ts`, `ios` build target in `tools/release/package.mjs` (`dist-ios/`, strips `_headers` and `blockout.glb`), npm scripts (`build:ios`, `ios:sync`, `ios:open`), `.gitignore` rules, and `docs/IOS.md`.
  - Generated `ios/` via SPM (`npx cap add ios --packagemanager SPM` — avoids broken system Ruby CocoaPods), configured native `AVAudioSession` (`.playback`, `.mixWithOthers`) in `ios/App/App/AppDelegate.swift`, fullscreen/encryption keys in `ios/App/App/Info.plist`, and cropped a clean opaque `1024×1024` `AppIcon-512@2x.png` centered on the gulet hole.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: `35/35` PASS (includes new `ios` adapter test).
    - `npm run release:all`: `AUDIT PASS` on `web`, `itch`, `crazygames` (`critical_gz=2.41 MiB`).
    - `npm run ios:sync`: `AUDIT PASS [ios]` (`critical_gz=2.41 MiB`, synced in `0.078s`).
    - Native Xcode Simulator build (`xcodebuild`, `iOS 27.3`, `CODE_SIGNING_ALLOWED=NO`): **`BUILD SUCCEEDED`** in `31s`.
    - Launched in `iPhone 17` Simulator and visually inspected `test-results/ios-sim-portrait.png`: true edge-to-edge fullscreen behind Dynamic Island, zero URL/status bar, crisp HUD and 5-slot dock.
  - **Not checked yet**: real USB iPhone audio/Taptic Engine haptics check and Xcode signing/Archive/TestFlight upload.

- **iOS App Store design & UX polish (5 improvements)**:
  - **Portrait framing (`src/sim/balance.ts`, `src/render/renderer.ts`)**: added `portraitBaseLookY: 1.55` scaled by `portraitFactor` (0 on landscape/desktop) so portrait view shows sunlit Aegean sky behind the `FOR SALE` card and cuts the flat bottom balcony band nearly in half.
  - **Branded Aegean launch splash (`ios/App/App/Assets.xcassets/Splash.imageset/`)**: rendered crisp `2732×2732` opaque RGB splash (`#0ea5c6 → #0369a1 → #1a2630`, glowing rounded-square AppIcon, bold `"Partial Sea View"` title + `"EGE DENİZ MANZARASI · DEMO"`) inside the center safe zone for portrait & landscape.
  - **In-app native iOS Privacy modal (`src/ui/i18n.ts`, `src/ui/hud.ts`, `src/style.css`, `src/main.ts`)**: prevents WKWebView `target="_blank"` navigation traps by opening a localized, closeable `.privacy-modal` on native iOS (using dedicated `.privacy-modal-title`/`.privacy-modal-body` classes).
  - **Floating `+N` scrap popups & Apple HIG tactile polish (`src/ui/hud.ts`, `src/style.css`, `src/main.ts`)**: added projected `.floating-scrap` popups (`is-bonus` gold highlight, max 8 concurrent, reduced-motion guard), `-webkit-tap-highlight-color: transparent`, `:active` `scale(0.95)` press feedback, and `.is-native-ios` safe-area insets.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: `35/35` PASS.
    - `npm run release:all` & `npm run ios:sync`: `AUDIT PASS` across `web`, `itch`, `crazygames`, and `ios` (`critical_gz=2.41 MiB`).
    - Playwright E2E: `m3-analytics` `3/3` PASS, `m5-dressed` `2/2` PASS (`96.1k/72` mobile), `smoke` `2/2` PASS (`[hammer-check] dist=5.9px`, `0` console errors).
    - `xcodebuild` + `iPhone 17` Simulator: **`BUILD SUCCEEDED`**, visually inspected `splash-2732x2732.png`, `test-results/m5-dressed-mobile.png`, and `test-results/ios-sim-portrait.png`.
  - **Not checked yet**: real USB iPhone landscape notch/audio/Taptic Engine haptics check and Xcode signing/Archive/TestFlight upload.

- **Visual & hit-juice polish (0% peephole, tiled Aegean balcony coping, hairline cracks, impact flash)**:
  - **0% starter weak-spot peephole & recessed brick patches (`src/render/wallMesh.ts`)**: softened `DRESSED_INTACT_COLORS.bare_brick` (`#b86d4c`), switched exposed intact brick cells to recessed jagged clusters (`z - 0.035`, `depth 0.94`), and opened a crumbling gap inside the starter weak-spot ring at `0%` (`brokenCells === 0` and `seaViewPercent === 0` preserved).
  - **Sun-baked tiled balcony coping & hairline plaster cracks (`src/render/shaders/surface.ts`, `src/sim/balance.ts`)**: added procedural terracotta tiles with limestone grout lines (`0.34 m` grid) and micro-bump for `tile` surfaces (turning the flat brown portrait bottom band into a real Mediterranean balcony ledge with `0` extra draw calls), added subtle hairline cracks to weathered plaster, and raised `portraitBaseLookY` (`1.55 → 1.85`).
  - **Hit juice (`src/render/renderer.ts`, `src/render/particles.ts`)**: added a pooled non-shadow `PointLight` impact flash (`2.3` normal / `4.2` weak-spot or sledgehammer / `3.6` collapse, fast `exp(-26*dt)` decay), bright lime-plaster highlight chips (`22%`), and punchier chip burst/velocity within existing pool sizes.
  - **Verified**:
    - `npm run typecheck`: PASS (`0` errors).
    - `npm test`: `35/35` PASS.
    - `npm run release:all`, `npm run build:ios`, and `npx cap copy ios`: `AUDIT PASS` (`critical_gz=2.41 MiB`).
    - `npx playwright test tests/e2e/m5-dressed.spec.ts tests/e2e/smoke.spec.ts`: `4/4` PASS (`1.4m`, `0` console errors, `[hammer-check] dist=5.1px`; desktop `0%` `105.4k/80`, `35%` `102.5k/82`, mobile `98.3k/74`).
    - Visually inspected: `test-results/m5-dressed-0pct.png`, `test-results/m5-dressed-35pct.png`, and `test-results/m5-dressed-mobile.png`.
  - **Not checked yet**: native iOS Simulator rebuild skipped (local Xcode removed to free disk space; `5.1 GiB` now free after Trash emptied).

## Next
- Real-device `?perf` FPS check by Caner on Mac (`60 fps`) and phone (`30 fps`) at `http://127.0.0.1:5173/?perf`, plus A/B playtest of `http://127.0.0.1:5173/?workers=1&perf`.
- Optional WebKit E2E check (`npm run test:e2e:webkit`) once WebKit browser binary is installed.
- Live publishing (when Caner is ready): follow `docs/RELEASE.md` for Cloudflare Pages / Workers Static Assets (free, no card), itch.io ZIP, and CrazyGames ZIP.

## Known Problems
- Headless Chromium FPS numbers are software-rendered (SwiftShader) and are not valid real-device benchmarks.
- WebKit E2E and real-device performance (Mac and phone) have not been tested yet.
- Audio playback is verified by code/API safety; human ear tuning of volumes/frequencies is needed during Caner's live playtest.
- Cloudflare deploy is intentionally deferred until Caner decides to publish.

## Decisions
- Batch dressed GLB materials by shader kind using Blender corner vertex colors (`51 -> 30` primitives) to keep mobile draw calls cleanly under `80` (`67`) with identical colors and shaders.
- Keep `?grey=1` loading `public/assets/blockout.glb` for exact side-by-side layout/art comparisons.
- Limit Rıza's Hardware strictly to 3 tools and 2 passives per `PROMPT.md`.
- Incorporate 3 `@gognaa` ideas cleanly: frontier weak spots, collapse/tool power spikes, and 3 hidden contractor surprises (2 styrofoam pockets + 1 copper pipe).
- All third-party dependencies remain logged in `docs/CREDITS.md`; zero external audio/texture files added in M5 (all textures procedural GLSL).
