# Analytics & Privacy Setup Guide (PostHog Cloud EU)

This guide covers click-by-click setup for **PostHog Cloud (EU region, free plan, no card required)** and the single dashboard needed to evaluate the demo.

## 1. Create the PostHog EU Project
1. Go to `https://eu.posthog.com` and create a free account (**EU Cloud**, not US Cloud).
2. Skip any paid add-ons or credit card prompts — the free tier includes **1 million events / month**.
3. Copy your **Project API Key** (`phc_...`) from **Project Settings → Project Variables**.
4. Place it in `.env.local` for local verification or in your static host's build environment variables as `VITE_POSTHOG_KEY`. **Never commit real keys to Git.**

## 2. Mandatory Privacy Setting (Cookieless Mode)
1. Open **Project Settings → Project Details / Privacy**.
2. Enable **Cookieless server hash mode** (required for `cookieless_mode: 'on_reject'` and `'always'`).
   - *Without this setting enabled in PostHog Cloud, events from players who chose "No" or started hitting the wall before choosing are silently ignored.*
3. Confirm **Autocapture** and **Session Replay** remain disabled (the client SDK also enforces both `false`).

## 3. Baseline Page Visits (Cloudflare Web Analytics)
1. When deploying the standalone site to Cloudflare Pages / Workers Static Assets, enable free **Cloudflare Web Analytics** in the dashboard.
2. This counts visitors who bounce before touching the wall or answering the consent bar (who never reach PostHog).

## 4. Testing & Excluding Your Own Visits
- **Exclude yourself:** open your deployed URL once with `?internal=1` (persists `psv_internal=1` in your browser; clear with `?internal=0`).
- **Inspect events locally (no network):** open `http://127.0.0.1:5173/?debug=events` to see every event, property, and consent transition live on screen.
- **Force live test send from localhost:** only when testing a real `VITE_POSTHOG_KEY` in `.env.local`, open `/?debug=events&force_track=1`. Automated bots (`navigator.webdriver`), `?internal=1`, and normal local dev never send network events.

## 5. Build One Dashboard ("Partial Sea View — Demo")
Create **one** dashboard with these insights:

1. **Daily Visitors** (Trends, Unique users, Day interval)
   - Split series by `new_or_returning is set` (Consented) vs `is not set` (Cookieless daily).
   - **Important:** Never add consented and cookieless users together into one **weekly or monthly** "unique users" number — cookieless anonymous IDs rotate daily.
2. **New vs Returning (Consented Only)** (Trends, filter `new_or_returning is set`, breakdown by `new_or_returning`).
3. **Consent Rate** (Formula or Pie chart on `game_ready`: percentage where `new_or_returning is set`). Always display **next to** the returning rate.
4. **Core Demo Funnel** (Funnel, ordered):
   1. `game_ready`
   2. `first_hit`
   3. `view_reached` (`percent = 25`)
   4. `view_reached` (`percent = 50`)
   5. `view_reached` (`percent = 100`)
   6. `full_game_interest`
5. **Median Play Time** (Trends, median of `session_end.play_seconds` and `view_reached.play_seconds` where `percent = 100`).
6. **Day-1 & Day-7 Retention** (Retention insight, start event `game_ready`, return event `game_ready`, **filter `new_or_returning is set`**).
7. **Traffic Source & Platform Breakdown** (Trends on `game_ready`, breakdown by `utm_source` and `platform`).
8. **FPS by Device Type** (Trends on `session_end`, average of `avg_fps` and `low_fps`, breakdown by `input_type`).

*(For CrazyGames builds, use CrazyGames' own dashboard for retention metrics — portal builds always run cookieless.)*

## 6. Event Reference (~15 events per session)
Every event carries common properties: `build_version`, `platform` (`web`, `itch`, `crazygames`), `seed`, `language` (`en`, `tr`), optional `utm_source`, and `new_or_returning` **only when consent is granted**.

| Event | Key Properties |
| --- | --- |
| `game_ready` | `load_ms`, `quality_level`, `input_type` |
| `first_hit` | `ms_since_ready` |
| `view_reached` | `percent` (`10`, `25`, `50`, `75`, `100`), `play_seconds` |
| `upgrade_bought` | `id`, `play_seconds` |
| `ending_chosen` | `choice` (`sell` or `keep`), `play_seconds` |
| `full_game_interest` | none |
| `session_end` | `play_seconds`, `max_view`, `hits`, `avg_fps`, `low_fps` (`sendBeacon`) |
| `client_error` | `type`, `message` (max 3/session, truncated) |

## 7. Go / Stop Decision Table
Judge **only after at least 200 outside players**:

| Metric | Continue | Fix the Feel First |
| --- | --- | --- |
| Reach 25% view | >= 60% | < 40% |
| Reach 100% view | >= 30% | < 15% |
| Click "Want the full game?" | >= 10% | < 4% |

If two rounds of feel fixes do not move these numbers, stop.
