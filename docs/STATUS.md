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
  - Verified:
    - `npm run assets` exited 0 (`tris=9279`, `429.7 KB`, zero warnings).
    - `npm run typecheck` passed (`tsc --noEmit`).
    - `npm test` passed (`8/8` Vitest tests across `wall.test.ts` and `sim.test.ts`, including pure `src/sim/` import boundary check).
    - `npm run build:web` passed in 206 ms: `index.html` 0.76 kB (0.44 kB gzip), `index-*.css` 2.35 kB (0.94 kB gzip), `index-*.js` 4,986.25 kB (1,836.06 kB gzip; `blockout.glb` 90.4 kB gzip). Total gzipped download ~1.91 MB (target 5 MB).
    - `npm run test:e2e` passed (`2/2` Playwright Chromium tests): desktop breaks wall 0% -> 100% with real pointer clicks, verified `totalCollapsedCells > 0`, `.complete-card` visible, zero console errors/warnings; mobile `390x844` breaks wall via touch taps cleanly.
    - Measured in headless Chromium: desktop `35,675–35,850` tris / `37–39` draw calls (budget 350k / 150); mobile `32,970` tris / `36` draw calls (budget 150k / 80).
    - Visually inspected `test-results/m1-0pct.png`, `m1-25pct.png` (mid-collapse 99% with 150/150 Rapier chunks falling), `m1-50pct.png` (settled rubble), `m1-100pct.png`, and `m1-mobile.png`.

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
