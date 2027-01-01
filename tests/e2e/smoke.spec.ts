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
  scrap: number;
  totalScrapEarned: number;
  activeTool: string;
  ownedTools: string[];
  ownedPassives: string[];
  housePrice: number;
  listingTier: string;
  endingPhase: string;
  weakSpotIndex: number | null;
  fullGameInterest: boolean;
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
  getToolTipScreenPoint(): { x: number; y: number } | null;
  getLastImpactToolTipScreenPoint(): { x: number; y: number } | null;
  getAliveCells(): Array<{ col: number; row: number }>;
  advanceCooldownForTest(maxTicks?: number): void;
}

type DebugWindow = Window & {
  __PSV_DEBUG__?: DebugHandle;
};

test('desktop M2 full loop: feel, shop upgrades, FOR SALE, evening tea ending, interest', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 720 });

  const consoleErrors: string[] = [];
  const consoleWarnings: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
    else if (msg.type() === 'warning' && msg.text().includes('PCFSoftShadowMap')) {
      consoleWarnings.push(msg.text());
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/?perf');
  await page.waitForFunction(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg !== undefined && dbg.isReady() && dbg.getStats() !== null;
  });

  // Opening line visible straight away; no blocking menu.
  await expect(page.locator('.opening-line')).toBeVisible();
  await expect(page.locator('.for-sale-card')).toBeVisible();
  await expect(page.locator('.sea-view-value')).toHaveText('0%');
  await page.screenshot({ path: 'test-results/m2-0pct.png' });

  // Verify settings toggles work cleanly (Mute + Settings popover Shake + Escape close).
  await page.getByRole('button', { name: /Sound On/i }).click();
  await expect(page.getByRole('button', { name: /Sound Off/i })).toBeVisible();
  await page.locator('[data-action="toggle-settings"]').click();
  await expect(page.locator('.settings-popover')).toBeVisible();
  await page.getByRole('button', { name: /Shake On/i }).click();
  await expect(page.getByRole('button', { name: /Shake Off/i })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.settings-popover')).toBeHidden();

  // Foreground plant blocks hits behind it.
  await page.mouse.move(85, 635);
  await page.mouse.click(85, 635);
  await page.waitForTimeout(250);
  const afterPlant = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
  );
  expect(afterPlant!.totalHits).toBe(0);

  // Verify the tool's striking head actually travels to a top-left brick (col=4, row=15) on impact.
  const topLeftTarget = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getWallScreenPoint(4, 15) ?? null
  );
  expect(topLeftTarget).not.toBeNull();
  await page.mouse.move(topLeftTarget!.x, topLeftTarget!.y);
  await page.mouse.click(topLeftTarget!.x, topLeftTarget!.y);
  // Read tip recorded on the real rendered impact frame so slow SwiftShader IPC never misses contact.
  const impactHandle = await page.waitForFunction(
    () => {
      const dbg = (window as DebugWindow).__PSV_DEBUG__;
      const st = dbg?.getState();
      if (!dbg || !st || st.totalHits < 1) return null;
      const tip = dbg.getLastImpactToolTipScreenPoint();
      return tip ? { tip, swingPhase: st.swingPhase } : null;
    },
    undefined,
    { timeout: 5_000, polling: 'raf' }
  );
  const impactData = await impactHandle.jsonValue();
  expect(impactData).not.toBeNull();
  const tipAtImpact = impactData!.tip;
  const impactDistPx = Math.hypot(
    tipAtImpact.x - topLeftTarget!.x,
    tipAtImpact.y - topLeftTarget!.y
  );
  console.log(
    `[hammer-check] phase=${impactData!.swingPhase} target=(${topLeftTarget!.x.toFixed(1)}, ${topLeftTarget!.y.toFixed(1)}) ` +
      `tip=(${tipAtImpact.x.toFixed(1)}, ${tipAtImpact.y.toFixed(1)}) ` +
      `dist=${impactDistPx.toFixed(1)}px`
  );
  expect(impactDistPx).toBeLessThan(90);
  await page.screenshot({ path: 'test-results/m2-hammer-strike-topleft.png' });
  await page.evaluate(() => {
    (window as DebugWindow).__PSV_DEBUG__?.advanceCooldownForTest(80);
  });

  let saved25 = false;
  let saved50 = false;
  let checkedFirstHit = false;
  let boughtAnyUpgrade = false;
  const skipped = new Set<string>();
  const retryCounts = new Map<string, number>();

  async function tryBuyAffordableInShop(): Promise<void> {
    const shopToggle = page.locator('.shop-toggle-btn');
    const dotVisible = await page.locator('.shop-badge-dot').isVisible();
    if (!dotVisible) return;

    await shopToggle.click();
    await expect(page.locator('.shop-drawer')).toBeVisible();

    const affordableBtns = page.locator('.shop-action-btn.is-affordable');
    const count = await affordableBtns.count();
    for (let i = 0; i < count; i += 1) {
      const btn = affordableBtns.first();
      if (await btn.isVisible()) {
        await btn.click();
        boughtAnyUpgrade = true;
      }
    }

    await page.locator('.shop-close-btn').click();
    await expect(page.locator('.shop-drawer')).toBeHidden();
  }

  async function hitCell(col: number, row: number): Promise<boolean> {
    const pre = await page.evaluate(
      ({ c, r }) => {
        const dbg = (window as DebugWindow).__PSV_DEBUG__;
        if (!dbg) return null;
        return {
          pt: dbg.getWallScreenPoint(c, r),
          beforeHits: dbg.getState().totalHits,
        };
      },
      { c: col, r: row }
    );
    if (!pre?.pt || pre.pt.x < 4 || pre.pt.x > 1276 || pre.pt.y < 4 || pre.pt.y > 716) {
      return false;
    }

    await page.mouse.click(pre.pt.x, pre.pt.y);
    const afterHits = await page.evaluate(() => {
      const dbg = (window as DebugWindow).__PSV_DEBUG__;
      dbg?.advanceCooldownForTest(80);
      return dbg?.getState().totalHits ?? 0;
    });
    return afterHits > pre.beforeHits;
  }

  const initialPrice = afterPlant!.housePrice;

  let guard = 0;
  while (guard < 650) {
    guard += 1;
    const state = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
    );
    if (!state) break;

    if (!checkedFirstHit && state.brokenCells > 0) {
      await expect(page.locator('.opening-line')).toBeHidden();
      expect(state.totalScrapEarned).toBeGreaterThan(0);
      checkedFirstHit = true;
    }

    if (!saved25 && state.seaViewPercent >= 25) {
      expect(state.housePrice).toBeGreaterThan(initialPrice);
      await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
      await page.screenshot({ path: 'test-results/m2-25pct.png' });
      saved25 = true;
    }
    if (!saved50 && state.seaViewPercent >= 50) {
      await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
      await page.screenshot({ path: 'test-results/m2-50pct.png' });
      saved50 = true;
    }
    if (state.seaViewPercent >= 100) {
      break;
    }

    if (guard % 8 === 0) {
      await tryBuyAffordableInShop();
    }

    const nextCell = await page.evaluate(
      (skipList) => {
        const dbg = (window as DebugWindow).__PSV_DEBUG__;
        if (!dbg) return null;
        const st = dbg.getState();
        const skipSet = new Set(skipList);
        const alive = dbg
          .getAliveCells()
          .filter((c) => !skipSet.has(`${c.col},${c.row}`));
        if (alive.length === 0) return null;

        // Target weak spot when available, then center opening until 50%, then support edges.
        if (st.weakSpotIndex !== null && st.seaViewPercent < 60) {
          const wr = Math.floor(st.weakSpotIndex / st.cols);
          const wc = st.weakSpotIndex % st.cols;
          const match = alive.find((c) => c.col === wc && c.row === wr);
          if (match) {
            const wpt = dbg.getWallScreenPoint(wc, wr);
            if (wpt && wpt.x >= 4 && wpt.x <= 1276 && wpt.y >= 4 && wpt.y <= 716) {
              return { ...match };
            }
          }
        }

        if (st.seaViewPercent < 40) {
          alive.sort(
            (a, b) =>
              Math.abs(a.col - 16) +
              Math.abs(a.row - 10) -
              (Math.abs(b.col - 16) + Math.abs(b.row - 10))
          );
        } else {
          const prio = (c: { col: number; row: number }) =>
            c.row === 0 ? 0 : c.col === 0 || c.col === st.cols - 1 ? 1 : 2;
          alive.sort(
            (a, b) => prio(a) - prio(b) || a.row - b.row || a.col - b.col
          );
        }

        for (const c of alive) {
          const pt = dbg.getWallScreenPoint(c.col, c.row);
          if (pt && pt.x >= 4 && pt.x <= 1276 && pt.y >= 4 && pt.y <= 716) {
            return c;
          }
        }
        return null;
      },
      Array.from(skipped)
    );

    if (!nextCell) break;
    const hitOk = await hitCell(nextCell.col, nextCell.row);
    if (!hitOk) {
      const key = `${nextCell.col},${nextCell.row}`;
      const tries = (retryCounts.get(key) ?? 0) + 1;
      retryCounts.set(key, tries);
      if (tries >= 3) {
        skipped.add(key);
      }
    }
  }

  const finalState = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
  );
  const finalStats = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getStats() ?? null
  );

  expect(finalState!.seaViewPercent).toBe(100);
  expect(finalState!.endingPhase).toBe('choosing');
  expect(boughtAnyUpgrade).toBe(true);
  expect(finalStats!.triangles).toBeLessThanOrEqual(350_000);
  expect(finalStats!.drawCalls).toBeLessThanOrEqual(150);

  // Let evening lighting transition warm up before capturing 100% screenshot.
  await page.waitForTimeout(1400);
  await expect(page.locator('.ending-card')).toBeVisible();
  await page.screenshot({ path: 'test-results/m2-100pct.png' });

  // Choose "Don't sell. Drink your tea." and click "Want the full game?".
  await page.locator('[data-ending="keep"]').click();
  await expect(page.locator('.ending-title')).toHaveText(/Tea time/i);
  await page.locator('[data-action="interest"]').click();
  await expect(page.locator('[data-action="interest"]')).toBeDisabled();

  const endedState = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
  );
  expect(endedState!.endingPhase).toBe('kept');
  expect(endedState!.fullGameInterest).toBe(true);
  await page.screenshot({ path: 'test-results/m2-ending.png' });

  expect(consoleErrors).toEqual([]);
  expect(consoleWarnings).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test.describe('mobile viewport', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('mobile breaks wall, updates FOR SALE, and opens Rıza shop cleanly', async ({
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

    for (const [col, row] of [
      [16, 10],
      [16, 10],
      [16, 10],
      [15, 10],
      [15, 10],
      [17, 10],
      [17, 10],
    ] as const) {
      const pt = await page.evaluate(
        ({ c, r }) =>
          (window as DebugWindow).__PSV_DEBUG__?.getWallScreenPoint(c, r) ?? null,
        { c: col, r: row }
      );
      if (pt && pt.x >= 4 && pt.x <= 386 && pt.y >= 4 && pt.y <= 840) {
        await page.touchscreen.tap(pt.x, pt.y);
        await page.evaluate(() => {
          (window as DebugWindow).__PSV_DEBUG__?.advanceCooldownForTest(80);
        });
      }
    }

    const state = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
    );
    const stats = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getStats() ?? null
    );

    expect(state!.totalHits).toBeGreaterThan(0);
    expect(state!.totalScrapEarned).toBeGreaterThan(0);
    expect(stats!.triangles).toBeLessThanOrEqual(150_000);
    expect(stats!.drawCalls).toBeLessThanOrEqual(80);

    // Verify ALL 5 quick-shop slots fit inside 390 px with >= 44 px height and zero clipping.
    const quickBtns = page.locator('.quick-shop-bar .quick-slot-btn');
    await expect(quickBtns).toHaveCount(5);
    for (let i = 0; i < 5; i += 1) {
      const box = await quickBtns.nth(i).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    const perfBox = await page.locator('.perf-overlay').boundingBox();
    const barBox = await page.locator('.quick-shop-bar').boundingBox();
    expect(perfBox!.y + perfBox!.height).toBeLessThanOrEqual(barBox!.y);

    // Verify shop toggle meets >= 44 px touch target and opens cleanly on mobile.
    const shopBox = await page.locator('.shop-toggle-btn').boundingBox();
    expect(shopBox!.height).toBeGreaterThanOrEqual(44);
    await page.locator('.shop-toggle-btn').tap();
    await expect(page.locator('.shop-drawer')).toBeVisible();
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
    await page.screenshot({ path: 'test-results/m2-mobile.png' });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
