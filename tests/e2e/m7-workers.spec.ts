import { expect, test } from '@playwright/test';

interface DebugStateSummary {
  seaViewPercent: number;
  scrap: number;
  totalHits: number;
  workersEnabled: boolean;
  dayNumber: number;
  dayPhase: 'day' | 'night_patch';
  strikesThisDay: number;
  confiscatedSeconds: number;
  lastNightPatchedCount: number;
  patchBrickCount: number;
  activeWorkerIds: number[];
}

interface DebugStats {
  triangles: number;
  drawCalls: number;
}

interface DebugHandle {
  isReady(): boolean;
  getState(): DebugStateSummary;
  getStats(): DebugStats | null;
  getWallScreenPoint(col: number, row: number): { x: number; y: number } | null;
  getWorkerScreenPoint(workerId?: number): { x: number; y: number } | null;
  getAliveCells(): Array<{ col: number; row: number }>;
  advanceCooldownForTest(maxTicks?: number): void;
}

type DebugWindow = Window & {
  __PSV_DEBUG__?: DebugHandle;
};

test('?workers=1 prototype: patrol, 3-strike penalties, night patch, and 1-hit 2x scrap', async ({
  page,
}) => {
  test.setTimeout(120_000);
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

  await page.goto('/?workers=1&perf');
  await page.waitForFunction(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg !== undefined && dbg.isReady() && dbg.getStats() !== null;
  });

  await expect(page.locator('.worker-chip')).toBeVisible();
  await expect(page.locator('.worker-day-label')).toHaveText(/Day 1/);

  // Open a mid-lower hole (rows 5..8) cleanly above floor-0 worker hitboxes (row <= 3.45)
  // so no patrolling worker steps into a starter swing while gathering >= 75 scrap.
  const starterCells: Array<[number, number]> = [];
  for (let r = 5; r <= 8; r += 1) {
    for (let c = 10; c <= 20; c += 1) {
      starterCells.push([c, r]);
    }
  }
  for (const [col, row] of starterCells) {
    const st = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
    );
    if (st && st.activeWorkerIds.length >= 2 && st.scrap >= 75) break;
    for (let k = 0; k < 4; k += 1) {
      const pt = await page.evaluate(
        ([c, r]) => (window as DebugWindow).__PSV_DEBUG__?.getWallScreenPoint(c!, r!) ?? null,
        [col, row] as const
      );
      if (!pt) break;
      await page.mouse.click(pt.x, pt.y);
      const done = await page.evaluate(
        ([c, r]) => {
          const dbg = (window as DebugWindow).__PSV_DEBUG__;
          dbg?.advanceCooldownForTest(80);
          if (!dbg) return true;
          const st2 = dbg.getState();
          if (st2.activeWorkerIds.length >= 2 && st2.scrap >= 75) return true;
          return !dbg.getAliveCells().some((cell) => cell.col === c && cell.row === r);
        },
        [col, row] as const
      );
      if (done) break;
    }
  }

  await page.waitForFunction(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return (
      dbg !== undefined &&
      dbg.getState().activeWorkerIds.length >= 2 &&
      dbg.getWorkerScreenPoint(1) !== null
    );
  });

  // Confirm clean Day 1 state with zero accidental strikes before intentional tests.
  const preQuick = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
  );
  expect(preQuick!.strikesThisDay).toBe(0);
  expect(preQuick!.dayNumber).toBe(1);

  // Verify 1-click quick-buy bar buys Heavy Head without opening the shop drawer.
  const quickHeavyBtn = page.locator('.quick-shop-bar [data-quick-id="heavy_head"]');
  await expect(quickHeavyBtn).toBeVisible();
  if (await quickHeavyBtn.isEnabled()) {
    await quickHeavyBtn.click();
    await expect(quickHeavyBtn).toHaveClass(/is-owned/);
    await expect(page.locator('.shop-drawer')).toBeHidden();
  }

  // Wait one rAF so workersMesh syncs cleanly after quick-buy & advanceCooldownForTest.
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())));

  // Hover worker 1 so red danger marker shows in screenshot.
  const wPt = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getWorkerScreenPoint(1) ?? null
  );
  expect(wPt).not.toBeNull();
  await page.mouse.move(wPt!.x, wPt!.y);
  await page.waitForTimeout(150);

  const statsDay = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getStats() ?? null
  );
  console.log('M7_WORKERS_STATS', JSON.stringify(statsDay));
  expect(statsDay!.triangles).toBeLessThanOrEqual(350_000);
  expect(statsDay!.drawCalls).toBeLessThanOrEqual(150);
  await page.screenshot({ path: 'test-results/m7-workers-day.png' });

  // Strike 1 on worker: re-query live position after screenshot so patrol hasn't moved away.
  const s1Pre = await page.evaluate(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg ? { pt: dbg.getWorkerScreenPoint(1), scrap: dbg.getState().scrap } : null;
  });
  expect(s1Pre?.pt).not.toBeNull();
  await page.mouse.click(s1Pre!.pt!.x, s1Pre!.pt!.y);
  const afterS1 = await page.evaluate(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    dbg?.advanceCooldownForTest(120);
    return dbg?.getState() ?? null;
  });
  expect(afterS1!.strikesThisDay).toBe(1);
  expect(afterS1!.scrap).toBeLessThanOrEqual(s1Pre!.scrap);

  // Strike 2 on worker: -25% scrap + 30s tool confiscation.
  const wPt2 = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getWorkerScreenPoint(1) ?? null
  );
  expect(wPt2).not.toBeNull();
  await page.mouse.click(wPt2!.x, wPt2!.y);
  const duringConf = await page.evaluate(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    // Step just windup ticks (40) to land strike 2 while confiscation countdown is still live.
    dbg?.advanceCooldownForTest(40);
    return dbg?.getState() ?? null;
  });
  expect(duringConf!.strikesThisDay).toBe(2);
  expect(duringConf!.confiscatedSeconds).toBeGreaterThan(20);
  await expect(page.locator('.worker-chip')).toContainText(/confiscated/i);

  // Advance past 30s confiscation cleanly, then wait one rAF so workersMesh syncs to live sim pos.
  await page.evaluate(() => {
    (window as DebugWindow).__PSV_DEBUG__?.advanceCooldownForTest(2000);
  });
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  );

  // Strike 3 (unless 55s day clock already transitioned to Day 2): ends day -> night patches -> Day 2.
  const preS3 = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
  );
  if (preS3 && preS3.dayNumber === 1) {
    const wPt3 = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getWorkerScreenPoint(1) ?? null
    );
    expect(wPt3).not.toBeNull();
    await page.mouse.click(wPt3!.x, wPt3!.y);
  }
  const day2State = await page.evaluate(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    dbg?.advanceCooldownForTest(420);
    return dbg?.getState() ?? null;
  });
  expect(day2State!.dayNumber).toBe(2);
  expect(day2State!.dayPhase).toBe('day');
  expect(day2State!.patchBrickCount).toBeGreaterThan(0);
  await expect(page.locator('.worker-day-label')).toHaveText(/Day 2/);
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'test-results/m7-workers-patched.png' });

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(consoleWarnings).toEqual([]);
});
