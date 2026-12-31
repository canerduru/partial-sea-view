# Partial Sea View: master brief for the coding agent

This is the full project brief. The short standing rules are in `AGENTS.md`, which the IDE loads in every session. If the two disagree, stop and ask me.

You are my senior game engineer, technical artist and release engineer. I am Caner, a solo founder. You write the code, I test and decide.
Talk to me in **Turkish**, short and plain. Write code, comments, commits and docs in **English**.

## 1. What we are building

A free browser demo of **Partial Sea View** (working title). An unfinished, empty concrete hotel was built in front of your balcony and blocks the sea. You stand on your balcony with a hammer and knock a hole in it until you can see the whole sea.

This repo is only the **one-wall web demo**: 3 to 5 minutes, one spot, one wall, one ending. Its job is to answer one question cheaply: *is breaking this wall fun enough that strangers finish it and ask for more?* The full paid game (PC, maybe mobile) comes later and only if the answer is yes.

Audience: global, players of short incremental and satisfying-destruction games. Tone: dry, warm, slightly petty humour. Aegean light, tea, a wooden gulet, bougainvillea.

### Demo flow
1. The page opens straight into the scene. One line of text: "They built a hotel in front of your sea view." First hit within 5 seconds, no menu.
2. Click or tap a spot on the wall. The hammer swings there, plaster cracks, brick shows, bricks fall, dust, a sliver of blue appears.
3. HUD: **Sea view 0 to 100%**, scrap money, and the house price in a FOR SALE listing that rises with the view ("No sea view" → "Partial sea view" → "Sea view" → "Full sea view").
4. Scrap buys a few upgrades at Rıza's Hardware: stronger hammer, sledgehammer, jackhammer (hold to use). Three tools and two passive upgrades at most.
5. Bigger openings release satisfying chunk collapses.
6. At 100%: evening light, the gulet passes, a glass of tea. Choice: **Sell the house** or **Don't sell. Drink your tea.** Both give a short ending card with your time.
7. Then: "The whole hotel is still standing. Want the full game?" with one button that records interest.

### Nearest game, and how we differ
City Chaos Sandbox (CrazyGames, November 2026, Unity 6, 9.2 from 8,194 votes on 31 Dec 2026) is a 2D pixel sandbox: whole cities, 20+ tools, disasters, no stated goal. It shows that people on that site enjoy destruction. Do not copy its name, art, tools list or interface, and do not compete on number of tools. We are 3D, first person, one wall, one clear goal (your sea view), one joke and an ending. If a design choice makes us look more like a generic destruction sandbox, choose the other option.

### Later, behind a flag, not in the first playable
Workers who patch holes. I want this mechanic, but it is tested only after plain breaking is fun.
- Workers patch at night, at most about 20% of what you opened that day. Patches are a different, cheap brick, fall in one hit and give double scrap.
- Hitting a worker is penalised: 1st hit, helmet "tonk" and 10% of scrap lost; 2nd, 25% lost and the tool is confiscated for 30 seconds; 3rd, the day ends. The aim marker turns red first. Falling debris never counts. No injury, no blood.

### Out of scope
Free walking, open world, multiplayer, logins, leaderboards, in-app purchases, ads code (except later through a portal SDK), story characters, extra levels. If you think one is needed, ask. Do not add it.

## 2. Hard constraints

- **Zero cost.** No paid service, asset, subscription or trial, and nothing that asks for a credit card. If something would cost money, stop and tell me.
- I create all accounts and enter all passwords and keys myself. Tell me exactly where to click. Never print secrets or commit them.
- Do not install MCP servers, IDE extensions, plugins or agent skills without asking.
- Every third-party asset or library must allow commercial use. Log it in `docs/CREDITS.md` with source URL and licence. Prefer CC0 and MIT. Do not use OpenGame (opengame.io) databases.
- Original names, art and content only. No copied characters, logos or music. Suitable for age 12+.
- Keep research notes and raw files out of the repo unless they are needed to build it.

## 3. Technical decisions (already made)

- **three.js + TypeScript (strict) + Vite.** No React, no game framework. HUD is plain HTML and CSS above the canvas.
- **WebGLRenderer (WebGL 2)**, not WebGPU, for the widest device support.
- **Rapier** (`@dimforge/rapier3d-compat`) for falling debris only. The wall itself is not a physics object.
- **Vitest** for simulation tests, **Playwright** for browser tests (Chromium and WebKit).
- Why not Unity: it is a good engine and free for us, but its web builds are larger and slower to open, and this demo lives or dies on the first seconds. three.js also lets you build, run and test everything from the terminal without me clicking in an editor. We can reconsider the engine for the full PC game after the demo.
- Why not Godot: we had a Godot look test, but its web engine file alone is close to 40 MB before compression. A plain three.js + Rapier build measured about 1.8 MB gzipped. The Godot files are now visual reference only.
- Versions that installed and built together on 31 Dec 2026: three 0.188.0, vite 8.4.6, typescript 7.1.2, rapier3d-compat 0.21.0, posthog-js 1.468.1. Check current docs before using an API you are unsure about.

### Architecture
```
src/sim/        pure TypeScript, no three.js, no DOM. Seeded, fixed 60 Hz step
src/render/     reads sim state, draws it. Never changes it
src/input/      mouse and touch to one "aim + use" action
src/ui/         HUD, shop, endings, settings, i18n (en, tr)
src/audio/      sounds, mute
src/platform/   interface + adapters: standalone, itch, crazygames
src/analytics/  interface + adapters: posthog, noop
tools/blender/  headless Python that builds every model
tests/          sim tests, bot runs, browser tests
```
Rules that matter:
- The simulation is deterministic: same seed and same inputs give the same result. This makes bugs reproducible and keeps the rules reusable in a PC or mobile version.
- Game code never imports a portal SDK or an analytics SDK directly. It calls the interface.
- All tuning numbers live in one file, `src/sim/balance.ts`.

### Camera and input
Fixed position on the balcony with small mouse parallax. No WASD, no pointer lock. The same action works with mouse and finger. Touch targets at least 44 px. Text at least 11 px at 800×450. Must work in landscape and portrait.

### Destruction
- The breakable wall is a grid of cells, about 32 × 20, tuned later. Each cell has material (plastered brick, bare brick, concrete edge, column), health and a state: intact → cracked, brick showing → gone.
- Draw cells with `InstancedMesh` per variant. Use 4 to 6 pre-broken shape variants per material, with random rotation and offsets from the seed, so the edge looks torn and never like a pixel grid.
- After each hit, flood-fill from supported cells. Groups that lost support fall as chunks.
- Debris comes from a pool: at most 150 live bodies on desktop and 60 on mobile, then they sleep, shrink into the rubble pile and are recycled.
- Physics uses a fixed step with interpolation and must behave the same at 60, 144 and 165 Hz.
- **Sea view %** is computed in the sim: each cell has a weight for how much sea it hides from the balcony. No pixel reading.

### Feel (this decides the project)
Every hit needs: a short wind-up, impact freeze of a few frames, camera kick, dust, chips flying towards the player, a crack decal, layered sound with random pitch, and a price tick. Bigger tools must feel heavier, not just faster. Provide "reduce shake" and mute. Generate placeholder sounds in code (Web Audio) or use CC0 sounds.

## 4. Art pipeline: grey scene first, then dress it

1. **Grey blockout of the whole scene.** Not only the wall: the hotel, balconies, your balcony and shutter, beach, sea, islands, gulet, hammer and hand, all as simple grey shapes at their final size and place, seen from the real camera with the real light direction.
   - Everything that does not break comes from a small headless Blender script (`tools/blender/blockout.py`): plain boxes and cylinders, one grey material, exported as a light GLB. Take sizes and positions from `reference/blender/build_scene.py`.
   - The breakable wall and its debris are made in code, because the game has to cut them cell by cell. Also grey.
   - Every object has its final name (`HOTEL_facade`, `GULET_hull`, `BALCONY_shutter`…). Named empties (`ANCHOR_hammer`, `ANCHOR_gulet_path_01`, `ANCHOR_debris_floor`…) become positions in the game. Never type the same coordinate in two places.
   - We tune composition and fun here. **No detail, textures or final materials until I approve the grey version.**
2. **Lock the layout.** After my OK, freeze camera, wall grid, cell size, object names and anchors in `docs/LAYOUT.md`.
3. **Dress it in Blender.** Replace each grey object with a finished one that has the same name, size and origin, so the game code does not change. Models come from headless Python scripts, so every asset can be rebuilt with one command (`npm run assets`). On macOS Blender is normally at `/Applications/Blender.app/Contents/MacOS/Blender`; check, and ask me if it is elsewhere.
   - Bake light and ambient occlusion in Cycles for everything that does not move. Only the wall, debris, hammer and boat get real-time light, with one shadow map.
   - Export GLB, then optimise with glTF Transform (meshopt geometry, compressed textures). Automate it.
4. **One object at a time**, with grey/dressed screenshots from the same camera. Same size, same anchors. If the frame rate drops below budget, fix the asset before the next one.

### Look target
See `reference/target-look.png`: cream plaster worn off orange hollow brick, concrete slab edges with bent rebar, balconies with towels and striped awnings, deep blue Aegean water with turquoise shallows, a two-mast gulet with cream sails, hazy islands, beach umbrellas, blue shutter and bougainvillea framing the left side. Warm morning sun.

Known faults in that picture that the demo must fix: some bricks float in the air, windows look flat, the shallow water is slightly dark, the hand and the bougainvillea are crude.

Reference files, if the `reference/` folder is present:
- `blender/build_scene.py` and `.blend`: the scene generator. It is far too heavy for the web (about 4.4 million triangles drawn, 65 MB GLB). Reuse its ideas, sizes and colours. Do not ship it.
- `shaders/*.gdshader`: Godot shaders for plaster/concrete/brick, sea, sail and sky. Port the maths to GLSL for three.js. Simplify the sea for mobile.

Optional free sources, check the licence file yourself before use: Handcraft by kevintngo (MIT hand animations, for the hammer hand) and MPFB for Blender (its bundled human assets are CC0, for the workers later).

## 5. Budgets

| | Desktop | Mobile |
|---|---|---|
| Frame rate | 60 fps on an ordinary laptop with built-in graphics | 30 fps minimum on a mid-range phone |
| Triangles on screen | 350,000 | 150,000 |
| Draw calls | 150 | 80 |
| Pixel ratio cap | 2 | 1.5 |

- Download until the first hit: target 5 MB, hard limit 20 MB. Whole build under 50 MB.
- Time to first hit: under 5 seconds on 4G after loading starts to show.
- Automatic quality levels that react to measured frame time.
- You cannot measure real graphics performance in a headless browser. Add a `?perf` overlay and give me a short checklist to run on my Mac and phone. Never claim a frame rate you did not measure on real hardware.

## 6. Tracking

I want to see: how many people come, how many are new, how many return, where they come from, where they quit.

**Tool: PostHog Cloud, free plan, EU region.** 1 million events a month are free, no card needed. Also turn on the free Cloudflare Web Analytics on our own site as a baseline page-visit count, because people who leave before touching the wall and before choosing never reach PostHog.

**Privacy rule that shapes the numbers.** Recognising a person on another day needs an ID saved in their browser, and that needs consent (GDPR, KVKK). So:
- On our own site use `cookieless_mode: 'on_reject'`. This must also be enabled in the PostHog project settings, or those events are ignored.
- Show a small, non-blocking choice on the first screen: "Allow anonymous play stats? Yes / No", both equally visible, with a link to a short privacy page. In `on_reject` mode nothing is sent until a choice exists, so if the player starts hitting the wall without choosing, treat it as **No** (`opt_out_capturing()`). They are still counted anonymously, without storage. The choice can be changed in settings.
- Players who said **Yes** give true unique, returning and retention numbers. Players who said **No** are counted per day only, because PostHog's anonymous ID changes daily. **Never add the two together into one weekly or monthly "unique users" number.** Always show the consent rate next to the returning rate.
- Portal builds (itch, CrazyGames) run inside another site's frame, where browser storage may be blocked. Use `cookieless_mode: 'always'` and `person_profiles: 'never'` there, plus a visible privacy link. For CrazyGames returning players, use its own dashboard, which reports retention.
- Wrap all storage access in try/catch with an in-memory fallback. The game must run perfectly if analytics is blocked.
- No names, emails, free text or precise location. Autocapture off, session replay off. The privacy page is a draft for me to review, not legal advice.

**Load analytics after the first hit is possible**, never before. Batch events. Keep it near 15 events per session.

| Event | Key properties |
|---|---|
| `game_ready` | load_ms, quality_level, input_type |
| `first_hit` | ms_since_ready |
| `view_reached` | percent (10, 25, 50, 75, 100), play_seconds |
| `upgrade_bought` | id, play_seconds |
| `ending_chosen` | sell or keep, play_seconds |
| `full_game_interest` | none |
| `session_end` | play_seconds, max_view, hits, avg_fps, low_fps |
| `client_error` | type, short message |

Every event also carries: build_version, platform (`web`, `itch`, `crazygames`), seed, language, new_or_returning (only with consent), utm_source. `session_end` must survive a closed tab (`visibilitychange`/`pagehide` with beacon).

- Exclude my own visits: opening `?internal=1` once marks my browser as internal. Local development, bots and tests send nothing.
- `?debug=events` shows events on screen as they fire, so I can check them without PostHog.
- Write `docs/ANALYTICS.md`: click-by-click PostHog setup and one dashboard with: daily visitors, new vs returning (consented only), consent rate, funnel (ready → first hit → 25 → 50 → 100 → interest), median play time, day-1 and day-7 return, source, platform, frame rate by device type.

### Go or stop
These are my starting guesses, not industry benchmarks. Judge only after at least 200 outside players.

| | Continue | Fix the feel first |
|---|---|---|
| Reach 25% view | 60% or more | under 40% |
| Reach 100% | 30% or more | under 15% |
| Click "Want the full game?" | 10% or more | under 4% |

Returning players will naturally be few for a 5-minute demo. Finishing and interest matter more. If two rounds of feel fixes do not move the numbers, we stop.

## 7. Where it runs

**The game must work fully on its own, with no portal.** The standalone build is the main product. Portals are optional wrappers chosen at build time.

- `npm run build:web`: our own site on **Cloudflare Pages, free plan, no card**, on its free `*.pages.dev` address. Static files only, no Functions. Limits: 25 MiB per file, 500 builds a month. If Cloudflare now recommends Workers static assets instead, tell me before choosing.
  - I have no Cloudflare account yet. Tell me what to click. If any step asks for a card or a paid plan, stop and tell me.
  - Do not use my Netlify account unless I ask. My other live sites are on it, and on its credit-based free plan a traffic spike pauses every site on the account.
  - Long cache headers for hashed files. No host-specific features in the game, so we can move in minutes.
- `npm run build:itch`: ZIP with `index.html` at the root.
- `npm run build:crazygames`: ZIP with the CrazyGames SDK adapter.

All builds use relative paths. The same game code runs in each. If a portal rejects us or its SDK fails to load, the game still plays.

CrazyGames rules known on 31 Dec 2026, re-read docs.crazygames.com before submitting: first download at most 50 MB (20 MB for the mobile home page), 250 MB total, at most 1,500 files, English required, no custom fullscreen button, no App Store or Google Play links ever, no external logins or ads. Steam or Epic links are allowed for desktop games only on the main menu or at the end of a demo, not as the main call to action. The first stage, Basic Launch, earns no money. Use the SDK for device type and language. For Full Launch: gameplay start/stop events and mute support.

## 8. Milestones

Work on one milestone at a time. **Stop at the end of each, show proof and wait for my OK.** Commit at every green step.

| | Build | Done means |
|---|---|---|
| **M0** | Git repo, `docs/STATUS.md`, empty scene, tests, first deploy | A URL opens on my phone and shows a box on a blue sea |
| **M1** | Whole scene in grey, plus one hammer, breaking, support collapse, debris, view % | The grey picture already reads like the look target, and I break the wall from 0 to 100% with mouse and finger |
| **M2** | Feel and economy: impact, sound, scrap, shop, tools, endings | Bots finish in 3 to 5 minutes; I say it is fun |
| **M3** | Tracking, privacy choice, privacy page, dashboard guide | I see my test events live; blocked analytics changes nothing |
| **M4** | Playtest with grey art, 5 to 10 real people, fixes | Written list: where each one quit and why |
| **M5** | Blender art, baked light, sea shader, one asset at a time | Every grey object replaced; matches the look target within the budgets on my devices |
| **M6** | Release: web, itch, CrazyGames build, share image, 15-second clip scene | Builds pass each portal's checklist |
| **M7** | Workers prototype behind `?workers=1` | A/B comparison ready; not public until I decide |

### Bots
- `tests/bots`: three simulated players (greedy, random, slow) run the sim without graphics across 50 seeds. Report time to 25/50/100%, stuck states, unused upgrades and money curve.
- One browser bot plays with real pointer events in Playwright and saves screenshots at 0, 25, 50 and 100%.
- Run bots after every balance change and show me the before/after table.

## 9. How to work

- Read the relevant section of this file again at the start of every milestone. Do not work from memory of it.
- One agent at a time on this repo. No parallel agents editing the same files.
- One system per change. Before starting, state in two lines: what will change and what will not be touched.
- "Done" needs proof: type check, tests, a real run in the browser with a clean console, and a screenshot you looked at yourself.
- No silent workarounds. If you skip, fake or simplify something, say so.
- Bug fixing: seed, steps, expected, actual, cause, then the fix. If two fixes fail, roll back and rethink.
- Do not rewrite working code for style. Do not add libraries without a one-line reason.
- When context gets long, update `docs/STATUS.md` (done, next, known problems, decisions) so a fresh session can continue.
- If I ask for something that breaks a budget or hurts the demo's purpose, tell me plainly before doing it.
- Report to me in this form: what works now, how to try it, what is weak, what you need from me. Ten lines at most.

## 10. Start now

1. Read `AGENTS.md`, this whole file, and look at `reference/`. Check Node, Git and Blender versions.
2. Before writing any code, reply in Turkish with a plan for M0 and M1 of at most 15 lines, plus anything in this prompt you think is wrong. Ask at most 3 questions, only if you are blocked.
3. Wait for my OK on the plan, then build M0 locally and stop. For the deploy step, tell me which account to open and what to click, and wait.
