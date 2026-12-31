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
    await page.waitForTimeout(400);

    // Hide HUD clutter and mount a crisp editorial corner badge strictly for the share image.
    await page.evaluate(() => {
      const hud = document.getElementById('hud');
      if (hud) hud.style.visibility = 'hidden';

      const badge = document.createElement('div');
      badge.style.cssText = [
        'position:fixed',
        'left:28px',
        'bottom:24px',
        'padding:14px 22px',
        'border-radius:12px',
        'background:rgba(15,23,32,0.82)',
        'border:1px solid rgba(255,255,255,0.22)',
        'color:#f8fafc',
        'font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
        'z-index:999',
        'box-shadow:0 12px 30px rgba(0,0,0,0.32)',
      ].join(';');
      badge.innerHTML =
        '<div style="font-size:12px;font-weight:700;letter-spacing:0.12em;color:#fde68a;margin-bottom:3px;text-transform:uppercase;">Free Browser Demo</div>' +
        '<div style="font-size:32px;font-weight:800;line-height:1.05;letter-spacing:-0.02em;">Partial Sea View</div>';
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
