# Partial Sea View — Status

## Done
- **M0 (completed earlier, `578a56e`)**: Git repo, Vite/TS/Vitest/Playwright scaffold, pure 60 Hz sim, standalone/noop adapters, `?perf` overlay.
- **M1 (grey blockout + breaking + collapse + Rapier debris + sea view %)**:
  - Fixed M0 real-browser console issues: inline SVG favicon in `index.html` (eliminates `/favicon.ico` 404) and `THREE.PCFShadowMap` in `src/render/renderer.ts` (eliminates Three.js 0.188 deprecation warning).
  - Installed `@dimforge/rapier3d-compat` (`^0.21.0`) and logged it in `docs/CREDITS.md`.
  - Built headless Blender script `tools/blender/blockout.py` (`npm run assets`) exporting `public/assets/blockout.glb` (9,279 tris, 429.7 KB raw / 90.4 KB gzipped) with final object names (`HOTEL_facade`, `HOTEL_balconies`, `BALCONY_wall`, `BALCONY_shutter`, `BALCONY_plant`, `BEACH_sand`, `BEACH_props`, `SEA_plane`, `ISLANDS_mesh`, `GULET_hull`, `BOATS_distant`, `HAMMER_model`) and `ANCHOR_*` empties (`ANCHOR_camera`, `ANCHOR_camera_target`, `ANCHOR_wall_origin`, `ANCHOR_wall_extent`, `ANCHOR_hammer`, `ANCHOR_debris_floor`, `ANCHOR_gulet_path_01`, `ANCHOR_gulet_path_02`). Strictly grey, zero Blender warnings.
  - Implemented pure TypeScript 32x20 breakable wall (`src/sim/wall.ts`), materials (`plaster_brick`, `bare_brick`, `concrete_slab`, `column`), 3 damage stages (`intact -> cracked -> gone`), seeded variants/jitter, 4-connected perimeter support flood-fill collapse, aim forgiveness, and weighted sea-view % (`0 -> 100%`).
  - Updated `src/sim/sim.ts` and `src/sim/balance.ts` for fixed 60 Hz deterministic hits, cooldown, hammer swing progress, and gulet drift phase.
  - Built unified mouse/touch `PointerEvent` input (`src/input/index.ts`).
  - Built 5-variant low-poly masonry `InstancedMesh` wall renderer (`src/render/wallMesh.ts`, 12 tris/cell, analytical raycast).
  - Built Rapier falling debris pool (`src/render/debris.ts`, desktop 150 / mobile 60, 3 grey `InstancedMesh`es, smooth interpolation, ballistic fallback if WASM fails).
  - Built `src/render/renderer.ts` loading `./assets/blockout.glb`, camera-local hammer rig (`ANCHOR_hammer`), gulet path drift, mouse parallax, dynamic portrait/landscape FOV, and subtle aim ring.
  - Built minimal M1 HTML/CSS HUD (`src/ui/hud.ts`, `src/ui/i18n.ts` en/tr) with Sea View % bar, first-hit hint, and 100% completion card (`Reset Wall`, touch target >= 44 px).
  - **9 M1 logic bugs fixed & verified**:
    1. High-Hz trigger swallowing fixed via `latchedTrigger` in `src/main.ts`; `blur`/`visibilitychange` clears held state in `src/input/index.ts`.
    2. Hammer swing sequence corrected in `src/sim/sim.ts`: `windup -> impact -> recover -> idle` (damage applies on impact, not before).
    3. Hammer aims and punches toward `(swingTargetCol, swingTargetRow)` in `src/render/renderer.ts`.
    4. Gravity-aware overhang support collapse in `src/sim/wall.ts`: bucketed Dijkstra from bottom slab (`row 0`) and side shear walls (`col 0, cols-1`); ceiling (`row 19`) is no longer anchored; concrete/column overhangs further than brick/plaster.
    5. Foreground occlusion (`BALCONY_wall`, `BALCONY_shutter`, `BALCONY_plant`) and open-hole raycast guard (`findHittableCell`) prevent breaking through foreground props or showing the reticle over open sea; `BALCONY_plant` shifted strictly left of the wall (`fx + rad * sx <= -0.72`).
    6. One-way bow-first gulet sail from `ANCHOR_gulet_path_01` (`x=-22`) to `ANCHOR_gulet_path_02` (`x=74`) wrapping behind hotel wings (never sails backwards).
    7. `ANCHOR_debris_floor` aligned to exact lower slab center (`z=-1.975`, half-depth `3.22`); sleeping debris shrinks after `2.5s` settle and recycles sleeping/shrinking chunks first.
    8. HUD percentage shows `1%` as soon as `0 < seaViewPercent < 1` (never stuck at `0%` after first bricks fall).
    9. `Reset Wall` clears `prevSnapshot`, `latchedTrigger`, and `accumulator` so zero 1-frame interpolation jumps occur.
  - Verified:
    - `npm run assets` exited 0 (`tris=9279`, `429.7 KB`, zero warnings).
    - `npm run typecheck` passed (`tsc --noEmit`).
    - `npm test` passed (`12/12` Vitest tests across `wall.test.ts` and `sim.test.ts`, including top-row gravity collapse, wind-up->impact order, cooldown gating, reset, and pure `src/sim/` boundary).
    - `npm run build:web` passed in 202 ms: `index.html` 0.76 kB (0.45 kB gzip), `index-*.css` 2.35 kB (0.94 kB gzip), `index-*.js` 4,988.97 kB (1,836.79 kB gzip; `blockout.glb` 90.4 kB gzip).
    - `npm run test:e2e` passed (`2/2` Playwright Chromium tests): desktop verified foreground plant occlusion (`totalHits === 0`), immediate `>= 1%` HUD update, gravity collapse (`totalCollapsedCells > 0`), `100%` completion card, clean `Reset Wall` back to `0%`, zero console errors/warnings; mobile `390x844` verified touch breaking and `>= 1%` HUD within budgets.
    - Measured in headless Chromium: desktop `35,595–35,770` tris / `36–37` draw calls; mobile `32,890` tris / `34` draw calls.
    - Visually inspected `m1-0pct.png`, `m1-25pct.png` (`26%` mid-collapse with 146/150 Rapier chunks falling onto exact slab), `m1-50pct.png` (`52%` cantilevered concrete beams), `m1-100pct.png` (bow-first gulet + `Reset Wall`), and `m1-mobile.png`.

## Next
- Let Caner play M1 live at `http://127.0.0.1:5173/?perf` and approve the grey composition & breaking feel.
- After OK: lock `docs/LAYOUT.md` (camera, wall grid, object names, anchors) and begin **M2** (feel, impact freeze/kick/dust, layered Web Audio sound, scrap economy, Rıza's Hardware shop, 3 tools, 2 passives, evening ending).

## Known Problems
- Headless Chromium FPS numbers are software-rendered (SwiftShader) and are not real-device benchmarks.
- WebKit E2E and real-device performance (Mac and phone) have not been tested yet.
- Cloudflare deploy is intentionally deferred per Caner's request.
- In `m1-0pct.png`, the hammer hand/forearm blockout is intentionally crude grey primitives (replaced in M5).

## Decisions
- Build M1 locally first; lock `docs/LAYOUT.md` only after Caner approves the grey scene.
- Hotel silhouette follows `reference/target-look.png` (finished balconies with towels, ACs, awnings, all grey in M1).
- `blockout.glb` exports `MAT_grey` single material and `ANCHOR_*` empties as single source of truth.
- `ANCHOR_hammer` is converted from world space into Three.js camera-local space so parent-axis conversion in glTF cannot place it behind the camera.
- Wall variants use crisp 12-tri tapered boxes (no diagonal front-quad warp) keeping total scene under 36k tris.
- Debris pool runs strictly outside `src/sim/` (`src/render/debris.ts`) using `@dimforge/rapier3d-compat` with a fixed step matching `FIXED_DT`.
