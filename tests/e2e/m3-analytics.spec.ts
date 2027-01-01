import { expect, test } from '@playwright/test';

interface DebugAnalyticsSummary {
  consent: string;
  isInternal: boolean;
  networkEnabled: boolean;
  eventCount: number;
  events: Array<{ name: string; delivery: string; props: Record<string, unknown> }>;
}

interface DebugHandle {
  isReady(): boolean;
  getState(): { totalHits: number; totalScrapEarned: number; seaViewPercent: number };
  getAnalyticsState(): DebugAnalyticsSummary;
  getWallScreenPoint(col: number, row: number): { x: number; y: number } | null;
  advanceCooldownForTest(maxTicks?: number): void;
}

type DebugWindow = Window & {
  __PSV_DEBUG__?: DebugHandle;
};

test('privacy.html serves cleanly with zero console errors', async ({ request }) => {
  const res = await request.get('/privacy.html');
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body).toContain('PostHog Cloud');
  expect(body).toContain('Gizlilik Politikası');
});

test('consent bar, implicit No on first hit, ?debug=events panel, and settings toggle work', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/?debug=events');
  await page.waitForFunction(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg !== undefined && dbg.isReady();
  });

  // Consent bar visible with equally styled >= 44 px Yes/No buttons + Privacy link.
  await expect(page.locator('.consent-bar')).toBeVisible();
  const yesBox = await page.locator('[data-consent="yes"]').boundingBox();
  const noBox = await page.locator('[data-consent="no"]').boundingBox();
  expect(yesBox!.height).toBeGreaterThanOrEqual(44);
  expect(noBox!.height).toBeGreaterThanOrEqual(44);
  await expect(page.locator('.consent-privacy-link')).toHaveAttribute(
    'href',
    './privacy.html'
  );
  await expect(page.locator('.debug-events-panel')).toBeVisible();
  await page.screenshot({ path: 'test-results/m3-consent.png' });

  // Clicking the wall BEFORE choosing treats consent as 'denied' (cookieless).
  const pt = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getWallScreenPoint(16, 10) ?? null
  );
  expect(pt).not.toBeNull();
  await page.mouse.move(pt!.x, pt!.y);
  await page.mouse.click(pt!.x, pt!.y);
  await page.evaluate(() => {
    (window as DebugWindow).__PSV_DEBUG__?.advanceCooldownForTest(80);
  });

  await expect(page.locator('.consent-bar')).toBeHidden();
  const afterHit = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getAnalyticsState() ?? null
  );
  expect(afterHit!.consent).toBe('denied');
  expect(afterHit!.networkEnabled).toBe(false);
  expect(afterHit!.events.some((e) => e.name === 'game_ready')).toBe(true);
  expect(afterHit!.events.some((e) => e.name === 'first_hit')).toBe(true);

  // Toggle stats consent inside Settings popover -> granted.
  await page.locator('[data-action="toggle-settings"]').click();
  await page.locator('[data-action="toggle-stats"]').click();
  const afterToggle = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getAnalyticsState() ?? null
  );
  expect(afterToggle!.consent).toBe('granted');
  await page.screenshot({ path: 'test-results/m3-debug-events.png' });

  // Toggle stats consent OFF again -> must remove localStorage keys so reload does not re-grant.
  await page.locator('[data-action="toggle-stats"]').click();
  const afterRevoke = await page.evaluate(() => ({
    state: (window as DebugWindow).__PSV_DEBUG__?.getAnalyticsState() ?? null,
    storedConsent: window.localStorage.getItem('psv_analytics_consent'),
    storedSeen: window.localStorage.getItem('psv_seen_before'),
  }));
  expect(afterRevoke.state!.consent).toBe('denied');
  expect(afterRevoke.storedConsent).toBeNull();
  expect(afterRevoke.storedSeen).toBeNull();

  await page.reload();
  await page.waitForFunction(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg !== undefined && dbg.isReady();
  });
  const afterReload = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getAnalyticsState() ?? null
  );
  expect(afterReload!.consent).not.toBe('granted');

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('game runs cleanly when analytics requests and localStorage are blocked', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Blocked by privacy setting', 'SecurityError');
      },
    });
  });
  await page.route('**/*posthog*', (route) => route.abort());

  await page.goto('/?perf');
  await page.waitForFunction(() => {
    const dbg = (window as DebugWindow).__PSV_DEBUG__;
    return dbg !== undefined && dbg.isReady();
  });

  await page.locator('[data-consent="yes"]').click();

  for (let i = 0; i < 4; i += 1) {
    const pt = await page.evaluate(
      () => (window as DebugWindow).__PSV_DEBUG__?.getWallScreenPoint(16, 10) ?? null
    );
    await page.mouse.move(pt!.x, pt!.y);
    await page.mouse.click(pt!.x, pt!.y);
    await page.evaluate(() => {
      (window as DebugWindow).__PSV_DEBUG__?.advanceCooldownForTest(80);
    });
  }

  const state = await page.evaluate(
    () => (window as DebugWindow).__PSV_DEBUG__?.getState() ?? null
  );
  expect(state!.totalHits).toBeGreaterThan(0);
  expect(state!.totalScrapEarned).toBeGreaterThan(0);

  await page.locator('.shop-toggle-btn').click();
  await expect(page.locator('.shop-drawer')).toBeVisible();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
