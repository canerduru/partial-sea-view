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
  swingPhase: string;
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

test('desktop grey blockout verifies occlusion, >=1% feedback, collapse, 100%, and reset', async ({
  page,
}) => {
  test.setTimeout(180_000);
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

  // Verify clicking the foreground plant (bottom-left) does NOT hit the wall behind it.
  await page.mouse.move(85, 635);
  await page.mouse.click(85, 635);
  await page.waitForTimeout(450);
  const afterPlantClick = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
  );
  expect(afterPlantClick!.totalHits).toBe(0);
  expect(afterPlantClick!.brokenCells).toBe(0);

  let saved25 = false;
  let saved50 = false;
  let checkedFirstPct = false;
  const skipped = new Set<string>();

  async function clickCell(col: number, row: number): Promise<boolean> {
    const pt = await page.evaluate(
      ({ c, r }) =>
        (window as DebugWindow).__PSV_DEBUG__?.getWallScreenPoint(c, r) ?? null,
      { c: col, r: row }
    );
    if (!pt || pt.x < 4 || pt.x > 1276 || pt.y < 4 || pt.y > 716) {
      return false;
    }
    // Wait until hammer is idle so the click reliably triggers a swing.
    await page.waitForFunction(
      () => (window as DebugWindow).__PSV_DEBUG__?.getState().swingPhase === 'idle',
      undefined,
      { timeout: 5_000 }
    );
    const beforeHits = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getState().totalHits ?? 0
    );
    await page.mouse.move(pt.x, pt.y);
    await page.mouse.click(pt.x, pt.y);
    let registered = false;
    await page.waitForFunction(
      (prevHits) => {
        const st = (window as DebugWindow).__PSV_DEBUG__?.getState();
        return st !== undefined && st.totalHits > prevHits && st.swingPhase === 'idle';
      },
      beforeHits,
      { timeout: 5_000 }
    ).then(
      () => {
        registered = true;
      },
      () => {
        registered = false;
      }
    );
    return registered;
  }

  // Step 1: Open the center window for the gulet + sea reveal.
  const centerTargets: Array<[number, number]> = [
    [16, 10],
    [16, 10],
    [14, 10],
    [18, 10],
    [16, 8],
    [16, 12],
    [13, 9],
    [19, 9],
    [13, 11],
    [19, 11],
    [15, 13],
    [17, 13],
    [14, 7],
    [18, 7],
  ];

  for (const [col, row] of centerTargets) {
    const alive = await page.evaluate(
      ({ c, r }) =>
        (window as DebugWindow).__PSV_DEBUG__
          ?.getAliveCells()
          .some((cell) => cell.col === c && cell.row === r) ?? false,
      { c: col, r: row }
    );
    if (!alive) continue;
    await clickCell(col, row);

    const state = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
    );
    if (state && !checkedFirstPct && state.brokenCells > 0) {
      const pctText = await page.locator('.sea-view-value').textContent();
      expect(pctText).not.toBe('0%');
      checkedFirstPct = true;
    }
    if (state && !saved25 && state.seaViewPercent >= 25) {
      await page.screenshot({ path: 'test-results/m1-25pct.png' });
      saved25 = true;
    }
    if (state && !saved50 && state.seaViewPercent >= 50) {
      await page.screenshot({ path: 'test-results/m1-50pct.png' });
      saved50 = true;
    }
  }

  expect(checkedFirstPct).toBe(true);

  // Step 2: Sweep bottom and side support rows first so gravity-aware collapse
  // drops overhanging masonry naturally down to 100%.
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

    const nextCell = await page.evaluate(
      (skipList) => {
        const dbg = (window as DebugWindow).__PSV_DEBUG__;
        if (!dbg) return null;
        const skipSet = new Set(skipList);
        const alive = dbg
          .getAliveCells()
          .filter((c) => !skipSet.has(`${c.col},${c.row}`));
        if (alive.length === 0) return null;
        const st = dbg.getState();
        const priority = (c: { col: number; row: number }) => {
          if (c.row === 0) return 0;
          if (c.col === 0 || c.col === st.cols - 1) return 1;
          return 2;
        };
        alive.sort(
          (a, b) =>
            priority(a) - priority(b) || a.row - b.row || a.col - b.col
        );
        for (const cell of alive) {
          const pt = dbg.getWallScreenPoint(cell.col, cell.row);
          if (pt && pt.x >= 4 && pt.x <= 1276 && pt.y >= 4 && pt.y <= 716) {
            return { ...cell, x: pt.x, y: pt.y };
          }
        }
        return null;
      },
      Array.from(skipped)
    );

    if (!nextCell) break;
    const hitOk = await clickCell(nextCell.col, nextCell.row);
    if (!hitOk) {
      skipped.add(`${nextCell.col},${nextCell.row}`);
    }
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

  if (!saved25) {
    await page.screenshot({ path: 'test-results/m1-25pct.png' });
  }
  if (!saved50) {
    await page.screenshot({ path: 'test-results/m1-50pct.png' });
  }
  await expect(page.locator('.complete-card')).toBeVisible();
  await page.screenshot({ path: 'test-results/m1-100pct.png' });

  // Verify clean Reset Wall behavior.
  await page.locator('.hud-button').click();
  await page.waitForFunction(() => {
    const st = (window as DebugWindow).__PSV_DEBUG__?.getState();
    return st !== undefined && st.brokenCells === 0 && st.totalHits === 0;
  });
  await expect(page.locator('.sea-view-value')).toHaveText('0%');
  await expect(page.locator('.complete-card')).toBeHidden();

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
      await page.waitForFunction(
        () => (window as DebugWindow).__PSV_DEBUG__?.getState().swingPhase === 'idle',
        undefined,
        { timeout: 5_000 }
      );
      const pt = await page.evaluate(
        ({ c, r }) =>
          (window as DebugWindow).__PSV_DEBUG__?.getWallScreenPoint(c, r) ??
          null,
        { c: col, r: row }
      );
      if (pt && pt.x >= 4 && pt.x <= 386 && pt.y >= 4 && pt.y <= 840) {
        await page.touchscreen.tap(pt.x, pt.y);
        await page.waitForTimeout(320);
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
    await expect(page.locator('.sea-view-value')).not.toHaveText('0%');
    expect(stats!.triangles).toBeGreaterThan(0);
    expect(stats!.triangles).toBeLessThanOrEqual(150_000);
    expect(stats!.drawCalls).toBeGreaterThan(0);
    expect(stats!.drawCalls).toBeLessThanOrEqual(80);

    await page.screenshot({ path: 'test-results/m1-mobile.png' });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
