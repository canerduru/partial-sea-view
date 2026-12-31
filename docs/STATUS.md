# Partial Sea View — Status

## Done
- **M0 (`578a56e`)**: Git repo, Vite/TS/Vitest/Playwright scaffold, pure 60 Hz sim, standalone/noop adapters, `?perf` overlay.
- **M1 (`14dfe60`, `86e8b0e`, `605523b`)**: Full grey blockout (`blockout.glb`, 9,279 tris, zero Blender warnings), 32x20 breakable wall, gravity-aware support collapse, Rapier debris pool, foreground/hole raycast occlusion, 9 logic bugs resolved, and layout locked in `docs/LAYOUT.md`.
- **M2 (feel, sound, economy, shop, surprises, endings, bots)**:
  - **Layout locked**: `docs/LAYOUT.md` freezes camera, 32x20 grid, object names, and `ANCHOR_*` empties.
  - **Economy & upgrades (`src/sim/economy.ts`, `src/sim/balance.ts`)**: scrap rewards (base + collapse chunk bonus + weak-spot bonus + copper pipe bonus), 4-tier `FOR SALE` house valuation (`$120k -> $520k`), Rıza's Hardware with strictly **3 tools** (`hammer`, `sledgehammer`, `jackhammer`) and **2 passives** (`heavy_head` +35% dmg, `salvage_bonus` +50% scrap & stronger weak spots).
  - **Weak spots & contractor surprises (`src/sim/wall.ts`)**: pulsing frontier weak spot (`1.45x` base / `1.75x` upgraded) and 3 hidden surprises per wall (`2` styrofoam shatter pockets, `1` copper pipe scrap bonus).
  - **Feel & visuals (`src/render/`)**: impact freeze frames (1–5 frames), damped spring camera kick (`Reduce Shake` disables it), pooled dust puffs & flying chips (`particles.ts`, 2 draw calls), procedural greyscale crack decals (`cracks.ts`, 1 draw call), 3 distinct grey tool silhouettes (hammer / heavy sledgehammer / pneumatic jackhammer), warm golden-amber evening light transition + Turkish tulip tea glass at 100%.
  - **Procedural Web Audio (`src/audio/index.ts`)**: lazy-unlocked layered thud/crack/ring impacts, collapse rumble, surprise chimes, shop buy bell, rate-limited price tick, and evening major-7th chord with persistent mute toggle.
  - **HUD & Endings (`src/ui/hud.ts`, `src/ui/i18n.ts`, `src/style.css`)**: opening one-liner (fades on first hit; no menu before play), `FOR SALE` card, scrap counter, collapsible Rıza's Hardware drawer (touch targets >= 44 px, affordable dot badge), `Mute` / `Reduce Shake` / `EN-TR` toggles, floating toasts, 100% evening choice (`Sell the house` / `Don't sell. Drink your tea.`), ending card with completion time, `"The whole hotel is still standing. Want the full game?"` interest button, and `Play Again`.
  - **Exact ray-projected tool targeting (`src/render/renderer.ts`)**: `computeToolStrikePose()` projects the clicked brick center onto the foreground strike plane (`z=-1.78` / `-1.86`) and places the active tool's striking head/tip directly on that ray during contact freeze (`hammer`, `sledgehammer`, `jackhammer`), verified in Playwright at `0.8–7.6 px` screen distance on top-left `(4, 15)`.
  - **Polish fixes**: updated `heavy_head` copy in `src/ui/i18n.ts` to match the real `+35%` multiplier; bumped `.shop-drawer` `z-index` in `src/style.css`; updated `advanceCooldownForTest()` in `src/main.ts` to consume a pending real `pointerdown` before stepping cooldown ticks so headless SwiftShader E2E stays fast and deterministic.
  - **Verified**:
    - `npm run typecheck` passed (`tsc --noEmit`).
    - `npm test` passed (`15/15` Vitest tests across `wall`, `economy`, `sim`, and `bots` — 150 simulated runs, zero stuck states, zero unused upgrades).
    - `npm run build:web` passed in 300 ms: `index.html` 0.76 kB (0.44 kB gzip), `index-*.css` 6.17 kB (1.84 kB gzip), `index-*.js` 5,029.35 kB (1,848.98 kB gzip; `blockout.glb` 90.4 kB gzip).
    - `npm run test:e2e` passed (`2/2` Playwright Chromium tests, `1.7m` total): desktop verified opening line fade, plant occlusion, exact top-left hammer-tip impact (`target=(416.9, 228.5)`, `tip=(410.5, 232.6)`, `dist=7.6px`; earlier runs `0.8px`, `5.2px`), Mute/Shake toggles, real Rıza's Hardware purchases, `FOR SALE` rising to `$520,000`, `100%` evening sunset + gulet + tea glass, `"Don't sell. Drink your tea."`, and interest flag (`0` errors, `0` warnings); mobile `390x844` passed (`4.9s`).
    - Measured in headless Chromium: desktop `38,547–38,914` tris / `40–44` draw calls; mobile `34,374` tris / `41` draw calls.
    - Visually inspected `m2-hammer-strike-topleft.png`, `m2-100pct.png` (sunset + gulet + tea glass), and `m2-mobile.png`.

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
- Let Caner play M2 live at `http://127.0.0.1:5173/?perf` and judge whether breaking feels fun across all 3 tools and ending choices.
- After OK: begin **M3** (PostHog EU cookieless tracking, privacy choice, privacy page, `?debug=events`, `docs/ANALYTICS.md`).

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
