import { expect, test } from '@playwright/test';

interface DebugState {
  tick: number;
  elapsedSeconds: number;
}

interface DebugStats {
  triangles: number;
  drawCalls: number;
  pixelRatio: number;
  width: number;
  height: number;
}

interface DebugHandle {
  getState(): DebugState;
  getStats(): DebugStats | null;
}

type DebugWindow = Window & {
  __PSV_DEBUG__?: DebugHandle;
};

test('desktop renders box on blue sea with clean console and ?perf overlay', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/?perf');

  const canvas = page.locator('#game-canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  expect(box?.width).toBeGreaterThanOrEqual(1200);
  expect(box?.height).toBeGreaterThanOrEqual(700);

  await expect(page.locator('.perf-overlay')).toBeVisible();

  await page.waitForFunction(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg !== undefined && dbg.getState().tick >= 10 && dbg.getStats() !== null;
  });

  const stats = await page.evaluate(() => (window as DebugWindow).__PSV_DEBUG__?.getStats() ?? null);
  expect(stats).not.toBeNull();
  expect(stats!.triangles).toBeGreaterThan(0);
  expect(stats!.triangles).toBeLessThanOrEqual(350_000);
  expect(stats!.drawCalls).toBeGreaterThan(0);
  expect(stats!.drawCalls).toBeLessThanOrEqual(150);

  await page.screenshot({ path: 'test-results/m0-desktop.png' });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test.describe('mobile viewport', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('mobile renders cleanly within mobile budgets', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/?perf');

    const canvas = page.locator('#game-canvas');
    await expect(canvas).toBeVisible();
    await expect(page.locator('.perf-overlay')).toBeVisible();

    await page.waitForFunction(() => {
      const dbg = (window as DebugWindow).__PSV_DEBUG__;
      return dbg !== undefined && dbg.getState().tick >= 10 && dbg.getStats() !== null;
    });

    const stats = await page.evaluate(() => (window as DebugWindow).__PSV_DEBUG__?.getStats() ?? null);
    expect(stats).not.toBeNull();
    expect(stats!.triangles).toBeGreaterThan(0);
    expect(stats!.triangles).toBeLessThanOrEqual(150_000);
    expect(stats!.drawCalls).toBeGreaterThan(0);
    expect(stats!.drawCalls).toBeLessThanOrEqual(80);

    await page.screenshot({ path: 'test-results/m0-mobile.png' });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
