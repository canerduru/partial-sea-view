#!/usr/bin/env node
/**
 * Captures a crisp 1200x630 Open Graph / social share image from the real
 * rendered game into public/og-image.png (showing ~42% opening with turquoise
 * Aegean sea, hero gulet, beach umbrellas, islands, hammer, and title badge).
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const OUT_FILE = path.join(ROOT, 'public', 'og-image.png');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function startServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const fullPath = path.join(rootDir, rel);
      if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath);
      res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function run() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('dist/index.html missing — run npm run build:web first.');
  }
  const { server, port } = await startServer(DIST_DIR);
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
    ],
  });

  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => {
      const dbg = window.__PSV_DEBUG__;
      return dbg !== undefined && dbg.isReady() && dbg.getStats() !== null;
    });

    // Break a scenic centered ~42-48% hole with the iconic starter hammer so sea, umbrellas, islands & gulet shine.
    const targets = [];
    for (let row = 4; row <= 15; row += 1) {
      for (let col = 6; col <= 24; col += 1) {
        targets.push([col, row]);
      }
    }
    targets.sort(
      (a, b) =>
        Math.hypot(a[0] - 15.0, a[1] - 9.5) - Math.hypot(b[0] - 15.0, b[1] - 9.5)
    );
    for (const [col, row] of targets) {
      const st = await page.evaluate(() => window.__PSV_DEBUG__?.getState() ?? null);
      if (st && st.seaViewPercent >= 44) break;
      const pt = await page.evaluate(
        ([c, r]) => {
          const dbg = window.__PSV_DEBUG__;
          if (!dbg) return null;
          const alive = dbg.getAliveCells().some((cell) => cell.col === c && cell.row === r);
          return alive ? dbg.getWallScreenPoint(c, r) : null;
        },
        [col, row]
      );
      if (!pt) continue;
      for (let k = 0; k < 5; k += 1) {
        await page.mouse.click(pt.x, pt.y);
        const done = await page.evaluate(
          ([c, r]) => {
            const dbg = window.__PSV_DEBUG__;
            dbg?.advanceCooldownForTest(70);
            if (!dbg) return true;
            const st2 = dbg.getState();
            if (st2.seaViewPercent >= 44) return true;
            return !dbg.getAliveCells().some((cell) => cell.col === c && cell.row === r);
          },
          [col, row]
        );
        if (done) break;
      }
    }
    // Frame the iconic two-mast wooden gulet dead-center inside the jagged brick & rebar hole!
    await page.evaluate(() => {
      window.__PSV_DEBUG__?.setGuletPhaseForCapture(0.39);
    });
    await page.waitForTimeout(450);

    // Hide live HUD and mount a crisp Aegean Estate Plaque share badge for social thumbnails.
    await page.evaluate(() => {
      const hud = document.getElementById('hud');
      if (hud) hud.style.visibility = 'hidden';

      const badge = document.createElement('div');
      badge.style.cssText = [
        'position:fixed',
        'left:28px',
        'bottom:24px',
        'border-radius:14px',
        'overflow:hidden',
        'background:rgba(252,247,236,0.96)',
        'border:3px solid rgba(26,38,48,0.28)',
        'color:#1a2630',
        'font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
        'z-index:999',
        'box-shadow:0 16px 38px rgba(15,23,32,0.38)',
      ].join(';');
      badge.innerHTML =
        '<div style="padding:7px 20px;background:#b84225;color:#fcf7ec;font-size:15px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;">FOR SALE &nbsp;&middot;&nbsp; $120K &rarr; $520K</div>' +
        '<div style="padding:12px 22px 15px;">' +
        '<div style="font-size:40px;font-weight:900;line-height:1.02;letter-spacing:-0.025em;color:#1a2630;">Partial Sea View</div>' +
        '<div style="font-size:15px;font-weight:700;color:#0369a1;margin-top:4px;letter-spacing:0.02em;">Free 3D Browser Demo &middot; Break the wall!</div>' +
        '</div>';
      document.body.appendChild(badge);
    });

    await page.waitForTimeout(150);
    fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
    await page.screenshot({ path: OUT_FILE });
    console.log(`OG_IMAGE_SAVED ${OUT_FILE} (${fs.statSync(OUT_FILE).size} bytes)`);
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
