import { expect, test } from '@playwright/test';

interface DebugStateSummary {
  seed: number;
  tick: number;
  elapsedSeconds: number;
  seaViewPercent: number;
  brokenCells: number;
  totalCells: number;
  totalHits: number;
  totalCollapsedCells: number;
  cols: number;
  rows: number;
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
}

type DebugWindow = Window & {
  __PSV_DEBUG__?: DebugHandle;
};

test('desktop grey blockout breaks from 0% to 100% with clean console and collapse', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 720 });

  const consoleErrors: string[] = [];
  const consoleWarnings: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    } else if (
      msg.type() === 'warning' &&
      msg.text().includes('PCFSoftShadowMap')
    ) {
      consoleWarnings.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/?perf');
  await page.waitForFunction(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg !== undefined && dbg.isReady() && dbg.getStats() !== null;
  });

  await expect(page.locator('#game-canvas')).toBeVisible();
  await expect(page.locator('.sea-view-panel')).toBeVisible();
  await expect(page.locator('.perf-overlay')).toBeVisible();

  await page.screenshot({ path: 'test-results/m1-0pct.png' });

  let saved25 = false;
  let saved50 = false;

  // Click helper that fires a real pointer click and waits for cooldown to advance
  // in simulation time (handles slower software rendering in headless Chromium).
  async function clickCell(col: number, row: number): Promise<void> {
    const pt = await page.evaluate(
      ({ c, r }) =>
        (window as DebugWindow).__PSV_DEBUG__?.getWallScreenPoint(c, r) ?? null,
      { c: col, r: row }
    );
    if (!pt || pt.x < 4 || pt.x > 1276 || pt.y < 4 || pt.y > 716) {
      return;
    }
    const before = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getState().elapsedSeconds ?? 0
    );
    await page.mouse.move(pt.x, pt.y);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForFunction(
      (prev) => {
        const dbg = (window as DebugWindow).__PSV_DEBUG__;
        return dbg !== undefined && dbg.getState().elapsedSeconds >= prev + 0.23;
      },
      before,
      { timeout: 5_000 }
    );
  }

  // Step 1: Open the center window so m1-25pct.png and m1-50pct.png show the gulet + sea reveal.
  const centerTargets: Array<[number, number]> = [];
  for (let r = 8; r <= 12; r += 2) {
    for (let c = 12; c <= 20; c += 2) {
      centerTargets.push([c, r]);
    }
  }
  for (const [col, row] of centerTargets) {
    for (let hit = 0; hit < 2; hit += 1) {
      const alive = await page.evaluate(
        ({ c, r }) =>
          (window as DebugWindow).__PSV_DEBUG__
            ?.getAliveCells()
            .some((cell) => cell.col === c && cell.row === r) ?? false,
        { c: col, r: row }
      );
      if (!alive) break;
      await clickCell(col, row);
    }
    const state = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
    );
    if (state && !saved25 && state.seaViewPercent >= 25) {
      await page.screenshot({ path: 'test-results/m1-25pct.png' });
      saved25 = true;
    }
  }

  // Step 2: Break perimeter cells (every 2nd cell; splash damages neighbors) so
  // flood-fill support collapse drops large sections cleanly to 100%.
  let guard = 0;
  while (guard < 260) {
    guard += 1;
    const state = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
    );
    if (!state) break;

    if (!saved25 && state.seaViewPercent >= 25) {
      await page.screenshot({ path: 'test-results/m1-25pct.png' });
      saved25 = true;
    }
    if (!saved50 && state.seaViewPercent >= 50) {
      await page.screenshot({ path: 'test-results/m1-50pct.png' });
      saved50 = true;
    }
    if (state.seaViewPercent >= 100) {
      break;
    }

    // Prefer perimeter cells first to maximize flood-fill chunk collapses.
    const nextCell = await page.evaluate(() => {
      const dbg = (window as DebugWindow).__PSV_DEBUG__;
      if (!dbg) return null;
      const alive = dbg.getAliveCells();
      if (alive.length === 0) return null;
      const st = dbg.getState();
      const isEdge = (c: { col: number; row: number }) =>
        c.col === 0 ||
        c.col === st.cols - 1 ||
        c.row === 0 ||
        c.row === st.rows - 1;
      alive.sort((a, b) => {
        const ae = isEdge(a) ? 0 : 1;
        const be = isEdge(b) ? 0 : 1;
        if (ae !== be) return ae - be;
        return a.row - b.row || a.col - b.col;
      });
      for (const cell of alive) {
        const pt = dbg.getWallScreenPoint(cell.col, cell.row);
        if (pt && pt.x >= 4 && pt.x <= 1276 && pt.y >= 4 && pt.y <= 716) {
          return { ...cell, x: pt.x, y: pt.y };
        }
      }
      return null;
    });

    if (!nextCell) break;

    await clickCell(nextCell.col, nextCell.row);
  }

  const finalState = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
  );
  const finalStats = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getStats() ?? null
  );

  expect(finalState).not.toBeNull();
  expect(finalStats).not.toBeNull();
  expect(finalState!.totalHits).toBeGreaterThan(0);
  expect(finalState!.totalCollapsedCells).toBeGreaterThan(0);
  expect(finalState!.seaViewPercent).toBe(100);
  expect(finalState!.brokenCells).toBe(finalState!.totalCells);
  expect(finalStats!.triangles).toBeGreaterThan(0);
  expect(finalStats!.triangles).toBeLessThanOrEqual(350_000);
  expect(finalStats!.drawCalls).toBeGreaterThan(0);
  expect(finalStats!.drawCalls).toBeLessThanOrEqual(150);

  await expect(page.locator('.complete-card')).toBeVisible();
  await page.screenshot({ path: 'test-results/m1-100pct.png' });

  expect(consoleErrors).toEqual([]);
  expect(consoleWarnings).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test.describe('mobile viewport', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('mobile breaks wall cells via touch taps within mobile budgets', async ({
    page,
  }) => {
    await page.goto('/?perf');
    await page.waitForFunction(() => {
      const dbg = (window as DebugWindow).__PSV_DEBUG__;
      return dbg !== undefined && dbg.isReady() && dbg.getStats() !== null;
    });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const taps: Array<[number, number]> = [
      [16, 10],
      [16, 10],
      [15, 10],
      [15, 10],
      [17, 10],
      [17, 10],
      [16, 11],
      [16, 11],
      [16, 9],
      [16, 9],
    ];

    for (const [col, row] of taps) {
      const pt = await page.evaluate(
        ({ c, r }) =>
          (window as DebugWindow).__PSV_DEBUG__?.getWallScreenPoint(c, r) ??
          null,
        { c: col, r: row }
      );
      if (pt && pt.x >= 4 && pt.x <= 386 && pt.y >= 4 && pt.y <= 840) {
        await page.touchscreen.tap(pt.x, pt.y);
        await page.waitForTimeout(245);
      }
    }

    const state = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
    );
    const stats = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getStats() ?? null
    );

    expect(state).not.toBeNull();
    expect(stats).not.toBeNull();
    expect(state!.seaViewPercent).toBeGreaterThan(0);
    expect(stats!.triangles).toBeGreaterThan(0);
    expect(stats!.triangles).toBeLessThanOrEqual(150_000);
    expect(stats!.drawCalls).toBeGreaterThan(0);
    expect(stats!.drawCalls).toBeLessThanOrEqual(80);

    await page.screenshot({ path: 'test-results/m1-mobile.png' });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
