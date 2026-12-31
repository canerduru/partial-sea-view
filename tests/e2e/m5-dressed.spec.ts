import { expect, test } from '@playwright/test';

interface DebugStateSummary {
  seaViewPercent: number;
  brokenCells: number;
  totalCells: number;
  totalHits: number;
}

interface DebugStats {
  triangles: number;
  drawCalls: number;
  activeDebris: number;
  debrisPoolSize: number;
  usingRapier: boolean;
  pixelRatio: number;
  width: number;
  height: number;
}

interface DebugHandle {
  isReady(): boolean;
  getState(): DebugStateSummary;
  getStats(): DebugStats | null;
  getWallScreenPoint(col: number, row: number): { x: number; y: number } | null;
  getAliveCells(): Array<{ col: number; row: number }>;
  advanceCooldownForTest(maxTicks?: number): void;
}

type DebugWindow = Window & {
  __PSV_DEBUG__?: DebugHandle;
};

test('desktop M5 grey vs dressed comparison and budgets at 0% and ~35%', async ({
  page,
}) => {
  test.setTimeout(180_000);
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

  // 1. Capture grey blockout reference from the exact same camera.
  await page.goto('/?grey=1&perf');
  await page.waitForFunction(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg !== undefined && dbg.isReady() && dbg.getStats() !== null;
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'test-results/m5-grey-compare.png' });

  // 2. Load dressed scene at 0%.
  await page.goto('/?perf');
  await page.waitForFunction(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg !== undefined && dbg.isReady() && dbg.getStats() !== null;
  });
  await page.waitForTimeout(300);

  const stats0 = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getStats() ?? null
  );
  expect(stats0).not.toBeNull();
  console.log('M5_DESKTOP_0PCT_STATS', JSON.stringify(stats0));
  expect(stats0!.triangles).toBeLessThanOrEqual(350_000);
  expect(stats0!.drawCalls).toBeLessThanOrEqual(150);
  await page.screenshot({ path: 'test-results/m5-dressed-0pct.png' });

  // 3. Break a centered hole to ~35% sea view so sea, beach, umbrellas, cypresses, islands, and gulet shine.
  const targets: Array<[number, number]> = [];
  for (let row = 5; row <= 13; row += 1) {
    for (let col = 8; col <= 21; col += 1) {
      targets.push([col, row]);
    }
  }
  targets.sort(
    (a, b) =>
      Math.hypot(a[0] - 14.5, a[1] - 9.0) - Math.hypot(b[0] - 14.5, b[1] - 9.0)
  );

  async function tryBuyAffordable(): Promise<void> {
    const dotVisible = await page.locator('.shop-badge-dot').isVisible();
    if (!dotVisible) return;
    await page.locator('.shop-toggle-btn').click();
    await expect(page.locator('.shop-drawer')).toBeVisible();
    const btns = page.locator('.shop-action-btn.is-affordable');
    const count = await btns.count();
    for (let i = 0; i < count; i += 1) {
      const btn = btns.first();
      if (await btn.isVisible()) {
        await btn.click();
      }
    }
    await page.locator('.shop-toggle-btn').click();
  }

  let st = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
  );
  for (const [col, row] of targets) {
    if (st && st.seaViewPercent >= 35) break;

    const pt = await page.evaluate(
      ([c, r]) => {
        const dbg = (window as DebugWindow).__PSV_DEBUG__;
        if (!dbg) return null;
        const alive = dbg.getAliveCells().some((cell) => cell.col === c && cell.row === r);
        return alive ? dbg.getWallScreenPoint(c!, r!) : null;
      },
      [col, row] as const
    );
    if (!pt) continue;

    for (let k = 0; k < 5; k += 1) {
      await page.mouse.click(pt.x, pt.y);
      st = await page.evaluate(() => {
        const dbg = (window as DebugWindow).__PSV_DEBUG__;
        dbg?.advanceCooldownForTest(70);
        return dbg?.getState() ?? null;
      });
      if (!st || st.seaViewPercent >= 35) break;
      const stillAlive = await page.evaluate(
        ([c, r]) => {
          const cells = (window as DebugWindow).__PSV_DEBUG__?.getAliveCells() ?? [];
          return cells.some((cell) => cell.col === c && cell.row === r);
        },
        [col, row] as const
      );
      if (!stillAlive) break;
    }

    await tryBuyAffordable();
  }

  await page.waitForTimeout(400);
  const st35 = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
  );
  const stats35 = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getStats() ?? null
  );
  console.log('M5_DESKTOP_35PCT_STATE', JSON.stringify(st35));
  console.log('M5_DESKTOP_35PCT_STATS', JSON.stringify(stats35));

  expect(st35!.seaViewPercent).toBeGreaterThanOrEqual(30);
  expect(stats35!.triangles).toBeLessThanOrEqual(350_000);
  expect(stats35!.drawCalls).toBeLessThanOrEqual(150);
  await page.screenshot({ path: 'test-results/m5-dressed-35pct.png' });

  expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  expect(consoleErrors, `console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  expect(consoleWarnings, `console warnings: ${consoleWarnings.join(' | ')}`).toEqual([]);
});

test('mobile M5 dressed budgets and touch break', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/?perf');
  await page.waitForFunction(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg !== undefined && dbg.isReady() && dbg.getStats() !== null;
  });

  const pt = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getWallScreenPoint(14, 10) ?? null
  );
  expect(pt).not.toBeNull();
  for (let i = 0; i < 6; i += 1) {
    await page.mouse.move(pt!.x, pt!.y);
    await page.mouse.down();
    await page.mouse.up();
    await page.evaluate(() => {
      (window as DebugWindow).__PSV_DEBUG__?.advanceCooldownForTest(70);
    });
  }
  await page.waitForTimeout(250);

  const stats = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getStats() ?? null
  );
  console.log('M5_MOBILE_STATS', JSON.stringify(stats));
  expect(stats!.triangles).toBeLessThanOrEqual(150_000);
  expect(stats!.drawCalls).toBeLessThanOrEqual(80);
  await page.screenshot({ path: 'test-results/m5-dressed-mobile.png' });

  expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  expect(consoleErrors, `console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
});
