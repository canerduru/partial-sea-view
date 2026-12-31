import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { expect, test } from '@playwright/test';

interface DebugStateSummary {
  seaViewPercent: number;
  endingPhase: string;
  activeTool: string;
}

interface DebugHandle {
  isReady(): boolean;
  isClipDone(): boolean;
  getState(): DebugStateSummary;
  getStats(): { triangles: number; drawCalls: number } | null;
  getWallScreenPoint(col: number, row: number): { x: number; y: number } | null;
  stepClipForTest(ticks: number): void;
  advanceCooldownForTest(maxTicks?: number): void;
}

type DebugWindow = Window & {
  __PSV_DEBUG__?: DebugHandle;
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function startStaticServer(
  rootDir: string,
  mountPrefix = ''
): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0] ?? '/';
      if (mountPrefix && !reqPath.startsWith(mountPrefix)) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      const sub = mountPrefix ? reqPath.slice(mountPrefix.length) : reqPath;
      const rel = sub === '' || sub === '/' ? 'index.html' : sub.replace(/^\/+/, '');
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
      if (typeof addr === 'object' && addr) {
        resolve({
          url: `http://127.0.0.1:${addr.port}${mountPrefix}`,
          close: () =>
            new Promise((r) => {
              server.close(() => r());
            }),
        });
      }
    });
  });
}

test('og-image.png serves HTTP 200 at 1200x630', async ({ page }) => {
  const res = await page.goto('/og-image.png');
  expect(res?.status()).toBe(200);
  const dims = await page.evaluate(async () => {
    const img = document.querySelector('img');
    if (!img) return null;
    if (!img.complete) {
      await new Promise((r) => {
        img.onload = r;
      });
    }
    return { w: img.naturalWidth, h: img.naturalHeight };
  });
  expect(dims).toEqual({ w: 1200, h: 630 });
});

test('?clip=1 runs deterministic 15s trailer arc cleanly to 100% evening shot', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 720 });

  const consoleErrors: string[] = [];
  const consoleWarnings: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
    else if (
      msg.type() === 'warning' &&
      !msg.text().includes('GPU stall due to ReadPixels')
    ) {
      consoleWarnings.push(msg.text());
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/?clip=1');
  await page.waitForFunction(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg !== undefined && dbg.isReady() && dbg.getStats() !== null;
  });

  // Step to mid-clip (~8.0s: sledgehammer -> jackhammer reveal).
  await page.evaluate(() => {
    (window as DebugWindow).__PSV_DEBUG__?.stepClipForTest(490);
  });
  await page.waitForTimeout(300);
  const midState = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
  );
  expect(midState!.seaViewPercent).toBeGreaterThan(15);
  await expect(page.locator('.hud-top-right')).toBeHidden();
  await page.screenshot({ path: 'test-results/m6-clip-mid.png' });

  // Step to clip end (15.0s: 100% golden sunset + hero gulet + tea glass).
  await page.evaluate(() => {
    (window as DebugWindow).__PSV_DEBUG__?.stepClipForTest(430);
  });
  await page.waitForTimeout(500);
  const endState = await page.evaluate(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg ? { state: dbg.getState(), done: dbg.isClipDone() } : null;
  });
  expect(endState!.state.seaViewPercent).toBe(100);
  expect(endState!.done).toBe(true);
  await page.screenshot({ path: 'test-results/m6-clip-end.png' });

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(consoleWarnings).toEqual([]);
});

test('itch build loads cleanly from a nested subdirectory URL', async ({ page }) => {
  const distItch = path.join(process.cwd(), 'dist-itch');
  test.skip(!fs.existsSync(distItch), 'dist-itch not built yet');

  const srv = await startStaticServer(distItch, '/html/12345/');
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  try {
    await page.goto(`${srv.url}index.html`);
    await page.waitForFunction(() => {
      const dbg = (window as DebugWindow).__PSV_DEBUG__;
      return dbg !== undefined && dbg.isReady() && dbg.getStats() !== null;
    });
    // Web consent bar and Stats button stay hidden on portals.
    await expect(page.locator('.consent-bar')).toBeHidden();
    await expect(page.locator('[data-action="toggle-stats"]')).toBeHidden();
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await srv.close();
  }
});

test('crazygames build works with mocked SDK and survives blocked SDK', async ({
  page,
}) => {
  const distCg = path.join(process.cwd(), 'dist-crazygames');
  test.skip(!fs.existsSync(distCg), 'dist-crazygames not built yet');

  const srv = await startStaticServer(distCg);
  try {
    // 1. Mocked CrazyGames SDK v3.
    await page.route('https://sdk.crazygames.com/**', (route) => {
      void route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: `
          window.__cgCalls = { init: 0, start: 0, stop: 0 };
          window.CrazyGames = {
            SDK: {
              init: () => { window.__cgCalls.init++; return Promise.resolve(); },
              user: { systemInfo: { countryCode: 'US', device: { type: 'desktop' } } },
              game: {
                settings: { muteAudio: true },
                gameplayStart: () => { window.__cgCalls.start++; },
                gameplayStop: () => { window.__cgCalls.stop++; },
                addSettingsChangeListener: () => {},
                removeSettingsChangeListener: () => {}
              },
              data: { getItem: () => null, setItem: () => {} }
            }
          };
        `,
      });
    });

    await page.goto(srv.url);
    await page.waitForFunction(() => {
      const dbg = (window as DebugWindow).__PSV_DEBUG__;
      return dbg !== undefined && dbg.isReady() && dbg.getStats() !== null;
    });

    // Respects SDK muteAudio=true and hides standalone consent bar.
    await expect(page.getByRole('button', { name: /Sound Off/i })).toBeVisible();
    await expect(page.locator('.consent-bar')).toBeHidden();

    const pt = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getWallScreenPoint(14, 10) ?? null
    );
    await page.mouse.click(pt!.x, pt!.y);
    await page.evaluate(() => {
      (window as DebugWindow).__PSV_DEBUG__?.advanceCooldownForTest(80);
    });
    const calls = await page.evaluate(
      () => (window as Window & { __cgCalls?: { init: number; start: number } }).__cgCalls
    );
    expect(calls?.init).toBe(1);
    expect(calls?.start).toBeGreaterThanOrEqual(1);

    // 2. Completely blocked SDK still plays cleanly without errors.
    await page.unroute('https://sdk.crazygames.com/**');
    await page.route('https://sdk.crazygames.com/**', (route) => route.abort());

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(srv.url);
    await page.waitForFunction(() => {
      const dbg = (window as DebugWindow).__PSV_DEBUG__;
      return dbg !== undefined && dbg.isReady() && dbg.getStats() !== null;
    });
    expect(pageErrors).toEqual([]);
  } finally {
    await srv.close();
  }
});
