import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createPostHogAnalytics } from '../../src/analytics/posthog';
import { createSessionTracker } from '../../src/analytics/sessionTracker';
import type { PlatformAdapter, PlatformId } from '../../src/platform/types';

function createMemoryPlatform(id: PlatformId = 'web'): PlatformAdapter {
  const store = new Map<string, string>();
  return {
    id,
    init: async () => {},
    isMobile: () => false,
    getLanguage: () => 'en',
    isAudioMuted: () => false,
    onMuteChange: () => () => {},
    storageGet: (k) => store.get(k) ?? null,
    storageSet: (k, v) => {
      store.set(k, v);
    },
    storageRemove: (k) => {
      store.delete(k);
    },
    gameplayStart: () => {},
    gameplayStop: () => {},
  };
}

describe('analytics (M3)', () => {
  it('sessionTracker emits first_hit once, milestones once each, real FPS, and session_end once', () => {
    const tracker = createSessionTracker();
    tracker.markReady(1000);

    expect(tracker.recordFirstHit(1850)).toEqual({ ms_since_ready: 850 });
    expect(tracker.recordFirstHit(2100)).toBeNull();

    tracker.recordHit();
    tracker.recordHit();

    expect(tracker.recordView(8, 2)).toEqual([]);
    expect(tracker.recordView(27, 15)).toEqual([
      { percent: 10, play_seconds: 15 },
      { percent: 25, play_seconds: 15 },
    ]);
    expect(tracker.recordView(27, 20)).toEqual([]);
    expect(tracker.recordView(100, 120)).toEqual([
      { percent: 50, play_seconds: 120 },
      { percent: 75, play_seconds: 120 },
      { percent: 100, play_seconds: 120 },
    ]);

    for (let i = 0; i < 60; i += 1) {
      tracker.recordFrameMs(16.67);
    }
    for (let i = 0; i < 31; i += 1) {
      tracker.recordFrameMs(33.34);
    }

    const end = tracker.buildSessionEnd(125);
    expect(end).toEqual({
      play_seconds: 125,
      max_view: 100,
      hits: 2,
      avg_fps: 45,
      low_fps: 30,
    });
    expect(tracker.buildSessionEnd(130)).toBeNull();
  });

  it('omits new_or_returning unless consent is granted, and tracks returning across visits', () => {
    const platform = createMemoryPlatform('web');
    const a = createPostHogAnalytics({
      platform,
      seed: 11,
      language: 'en',
      buildVersion: '0.3.0-m3',
      posthogKey: 'phc_test_key',
      isDev: true,
      hostname: 'example.com',
      webdriver: false,
    });

    expect(a.requiresConsentPrompt()).toBe(true);
    expect(a.isNetworkEnabled()).toBe(false);

    a.track('game_ready', { load_ms: 100 });
    expect(a.getDebugHistory()[0]?.props.new_or_returning).toBeUndefined();

    a.setConsent('denied');
    expect(a.requiresConsentPrompt()).toBe(false);
    expect(platform.storageGet('psv_analytics_consent')).toBeNull();
    a.track('first_hit', { ms_since_ready: 50 });
    expect(a.getDebugHistory()[1]?.props.new_or_returning).toBeUndefined();

    a.setConsent('granted');
    expect(platform.storageGet('psv_analytics_consent')).toBe('granted');
    a.track('view_reached', { percent: 10, play_seconds: 5 });
    expect(a.getDebugHistory()[2]?.props.new_or_returning).toBe('new');

    // Second visit with same storage recognizes returning consented player.
    const b = createPostHogAnalytics({
      platform,
      seed: 11,
      language: 'en',
      buildVersion: '0.3.0-m3',
      posthogKey: 'phc_test_key',
      isDev: true,
      hostname: 'example.com',
      webdriver: false,
    });
    expect(b.getConsent()).toBe('granted');
    expect(b.requiresConsentPrompt()).toBe(false);
    b.track('game_ready', { load_ms: 90 });
    expect(b.getDebugHistory()[0]?.props.new_or_returning).toBe('returning');
  });

  it('suppresses network for ?internal=1, webdriver bots, dev, and blank key', () => {
    const platform = createMemoryPlatform('web');
    const internal = createPostHogAnalytics({
      platform,
      seed: 11,
      language: 'en',
      buildVersion: '0.3.0-m3',
      posthogKey: 'phc_test_key',
      isDev: false,
      search: '?internal=1',
      hostname: 'psv.pages.dev',
      webdriver: false,
    });
    expect(internal.isInternal()).toBe(true);
    expect(internal.isNetworkEnabled()).toBe(false);

    const bot = createPostHogAnalytics({
      platform: createMemoryPlatform('web'),
      seed: 11,
      language: 'en',
      buildVersion: '0.3.0-m3',
      posthogKey: 'phc_test_key',
      isDev: false,
      search: '',
      hostname: 'psv.pages.dev',
      webdriver: true,
    });
    expect(bot.isNetworkEnabled()).toBe(false);

    const noKey = createPostHogAnalytics({
      platform: createMemoryPlatform('web'),
      seed: 11,
      language: 'en',
      buildVersion: '0.3.0-m3',
      posthogKey: '',
      isDev: false,
      search: '',
      hostname: 'psv.pages.dev',
      webdriver: false,
    });
    expect(noKey.isNetworkEnabled()).toBe(false);
  });

  it('keeps portal builds permanently cookieless with no consent prompt', () => {
    const itch = createPostHogAnalytics({
      platform: createMemoryPlatform('itch'),
      seed: 11,
      language: 'en',
      buildVersion: '0.3.0-m3',
      posthogKey: 'phc_test_key',
      isDev: false,
      hostname: 'html-classic.itch.zone',
      webdriver: false,
    });
    expect(itch.requiresConsentPrompt()).toBe(false);
    expect(itch.getConsent()).toBe('denied');
    itch.setConsent('granted');
    expect(itch.getConsent()).toBe('denied');
  });

  it('restricts posthog-js imports strictly to src/analytics/posthog.ts', () => {
    const simDir = join(process.cwd(), 'src', 'sim');
    for (const file of readdirSync(simDir).filter((f) => f.endsWith('.ts'))) {
      const src = readFileSync(join(simDir, file), 'utf8');
      expect(src).not.toContain('posthog-js');
    }
    const mainSrc = readFileSync(join(process.cwd(), 'src', 'main.ts'), 'utf8');
    expect(mainSrc).not.toContain('posthog-js');
  });

  it('revokes persisted GDPR/KVKK consent and seen flag when setConsent(denied) is called', () => {
    const platform = createMemoryPlatform('web');
    const a = createPostHogAnalytics({
      platform,
      seed: 11,
      language: 'tr',
      buildVersion: '0.7.1',
      inputType: 'touch',
      posthogKey: 'phc_test_key',
      isDev: true,
      hostname: 'example.com',
      webdriver: false,
    });

    a.setConsent('granted');
    expect(platform.storageGet('psv_analytics_consent')).toBe('granted');
    expect(platform.storageGet('psv_seen_before')).toBe('1');
    a.track('game_ready', { load_ms: 50 });
    expect(a.getDebugHistory()[0]?.props.new_or_returning).toBe('new');
    expect(a.getDebugHistory()[0]?.props.input_type).toBe('touch');

    a.setConsent('denied');
    expect(platform.storageGet('psv_analytics_consent')).toBeNull();
    expect(platform.storageGet('psv_seen_before')).toBeNull();
    a.track('first_hit', { ms_since_ready: 100 });
    expect(a.getDebugHistory()[1]?.props.new_or_returning).toBeUndefined();
    expect(a.getDebugHistory()[1]?.props.input_type).toBe('touch');

    // Fresh visit after revocation must NOT restore granted consent.
    const fresh = createPostHogAnalytics({
      platform,
      seed: 11,
      language: 'tr',
      buildVersion: '0.7.1',
      inputType: 'touch',
      posthogKey: 'phc_test_key',
      isDev: true,
      hostname: 'example.com',
      webdriver: false,
    });
    expect(fresh.getConsent()).toBe('unset');
    expect(fresh.requiresConsentPrompt()).toBe(true);
    fresh.track('game_ready', { load_ms: 40 });
    expect(fresh.getDebugHistory()[0]?.props.new_or_returning).toBeUndefined();
  });

  it('attaches input_type to session_end and supports reopenSession after tab resume', () => {
    const platform = createMemoryPlatform('web');
    const a = createPostHogAnalytics({
      platform,
      seed: 11,
      language: 'en',
      buildVersion: '0.7.1',
      inputType: 'mouse',
      posthogKey: 'phc_test_key',
      isDev: true,
      hostname: 'example.com',
      webdriver: false,
    });
    const tracker = createSessionTracker();
    tracker.markReady(0);
    tracker.recordHit();
    tracker.recordView(40, 12);

    const firstEnd = tracker.buildSessionEnd(12);
    expect(firstEnd).not.toBeNull();
    expect(tracker.buildSessionEnd(13)).toBeNull();
    a.flushSessionEnd({ ...firstEnd! });
    expect(a.getDebugHistory()[0]?.props.input_type).toBe('mouse');

    tracker.reopenSession();
    tracker.recordView(100, 35);
    const secondEnd = tracker.buildSessionEnd(35);
    expect(secondEnd).not.toBeNull();
    expect(secondEnd?.max_view).toBe(100);
  });
});
