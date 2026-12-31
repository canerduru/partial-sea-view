# Partial Sea View — Release Guide (M6)

All three builds compile from the exact same codebase using relative `./` paths and run cleanly even if any portal SDK, analytics script, or browser storage is blocked.

## Build Commands

```bash
npm run build:web         # Standalone static build -> dist/ (includes _headers)
npm run build:itch        # itch.io HTML5 ZIP -> release/partial-sea-view-itch.zip
npm run build:crazygames  # CrazyGames SDK v3 ZIP -> release/partial-sea-view-crazygames.zip
npm run release:all       # Builds, zips, and audits all three targets
```

Every build automatically runs `tools/release/package.mjs` checks:
- `index.html` at root (and ZIP root)
- Zero root-relative `src="/"` or `href="/"` paths in `index.html` / `privacy.html`
- File count `<= 1,500`, largest file `< 25 MiB`, total `< 50 MiB`, critical initial gzip `< 5 MiB` (hard limit `20 MiB`)
- Zero forbidden strings (`apps.apple.com`, `play.google.com`, `requestFullscreen`)
- `crazygames-sdk-v3.js` present **only** in the CrazyGames build

## 1. Standalone Web — Cloudflare (Free Plan, No Card)

> Note: Cloudflare now recommends **Workers Static Assets** for new static projects, while **Cloudflare Pages** also remains free (25 MiB/file, 500 builds/month, no Functions needed). Both support `public/_headers` caching rules and require no credit card.

### Option A: Cloudflare Pages (GitHub-connected)
1. Create a free account at `dash.cloudflare.com` (stop if any step asks for a card).
2. Open **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Select `canerduru/partial-sea-view`, branch `main`.
4. Build settings:
   - Build command: `npm run build:web`
   - Build output directory: `dist`
5. Optional environment variables (skip if testing without analytics):
   - `VITE_POSTHOG_KEY` (EU Cloud project key — never commit to Git)
   - `VITE_POSTHOG_HOST=https://eu.i.posthog.com`
6. Deploy. You get a free `*.pages.dev` URL with long-lived cache headers from `public/_headers`.
7. Optional: enable **Cloudflare Web Analytics** (free, cookie-free) under **Analytics & Logs** → **Web Analytics**.

### Option B: Workers Static Assets
If Cloudflare routes you to Workers Static Assets:
- Set build command `npm run build:web` and assets directory `dist/`. Static files only, no Worker script required.

## 2. itch.io HTML5 Upload

1. Run `npm run build:itch` (creates `release/partial-sea-view-itch.zip` with `index.html` at the root).
2. On `itch.io/dashboard` → **Create new project**.
3. Set **Kind of project** to `HTML`.
4. Upload `release/partial-sea-view-itch.zip` and tick **This file will be played in the browser**.
5. Viewport settings: `1280 × 720`, tick **Mobile friendly** and **Fullscreen button** (itch provides the fullscreen button — our game ships none).
6. Upload `public/og-image.png` as the cover image (or crop nicely to 630×500).
7. Privacy/analytics: itch builds run with `cookieless_mode: 'always'` and `person_profiles: 'never'`, and hide the web consent banner while keeping the `Privacy` link visible.

## 3. CrazyGames Submission Checklist

1. Re-read `docs.crazygames.com` rules immediately before submitting.
2. Run `npm run build:crazygames` (`release/partial-sea-view-crazygames.zip`).
3. Verify checklist items:
   - First download well under `20 MB` mobile / `50 MB` desktop (`~2.25 MiB` gzipped)
   - Total `< 250 MB` and `<= 1,500` files (`7` files)
   - English default UI (`TR` toggle available)
   - No custom fullscreen button
   - No App Store / Google Play links, no external logins or ads
   - SDK v3 wired for `init()`, `device.type`, `countryCode`, `gameplayStart()`, `gameplayStop()`, and `muteAudio` settings listener
   - Runs cleanly even if `crazygames-sdk-v3.js` is blocked
4. Note: **Basic Launch** does not monetize; verify `gameplayStart` / `gameplayStop` and mute behavior in CrazyGames QA Preview before Full Launch.

## 4. Recording the 15-Second Clip (`?clip=1`)

1. Start the local server (`npm run dev -- --host 127.0.0.1 --port 5173`) or open your live URL with `?clip=1`.
2. Open `http://127.0.0.1:5173/?clip=1` in Chrome at `1280 × 720` (clean view: no top-right buttons, consent bar, or shop drawer).
3. Record for 15 seconds (macOS: `Cmd + Shift + 5` → Record Selected Portion):
   - `0.0–1.5s`: Intact wall + opening line
   - `1.5–5.5s`: Hammer reveals the turquoise Aegean sea
   - `5.5–10.5s`: Sledgehammer & jackhammer trigger chunk collapses revealing umbrellas, islands, and gulet
   - `10.5–15.0s`: 100% golden-amber evening sunset, centered gulet, and Turkish tea glass
4. Regenerate the share image anytime with:
   ```bash
   npm run build:web && node tools/release/capture-og.mjs
   ```
