import { describe, expect, it, vi } from 'vitest';
import { createCrazyGamesPlatform } from '../../src/platform/crazygames';
import { createIosPlatform } from '../../src/platform/ios';
import { createItchPlatform } from '../../src/platform/itch';
import { createStandalonePlatform } from '../../src/platform/standalone';

describe('platform adapters (M6)', () => {
  it('standalone and itch adapters work cleanly with safe in-memory storage fallback', async () => {
    for (const p of [createStandalonePlatform(), createItchPlatform()]) {
      await p.init();
      expect(p.isAudioMuted()).toBe(false);
      const unsub = p.onMuteChange(() => {});
      unsub();
      p.gameplayStart();
      p.gameplayStop();
      p.storageSet('k', 'v');
      expect(p.storageGet('k')).toBe('v');
      p.storageRemove('k');
      expect(p.storageGet('k')).toBeNull();
    }
  });

  it('crazygames adapter forwards SDK v3 init, device, language, deduped gameplay, and mute events', async () => {
    const listenerHolder: { fn?: (s: { muteAudio?: boolean }) => void } = {};
    const initMock = vi.fn().mockResolvedValue(undefined);
    const startMock = vi.fn();
    const stopMock = vi.fn();
    const removeMock = vi.fn();
    const dataStore = new Map<string, string>();

    const platform = createCrazyGamesPlatform({
      getSdk: () => ({
        init: initMock,
        user: {
          systemInfo: {
            countryCode: 'TR',
            device: { type: 'mobile' },
          },
        },
        game: {
          gameplayStart: startMock,
          gameplayStop: stopMock,
          settings: { muteAudio: true },
          addSettingsChangeListener: (fn) => {
            listenerHolder.fn = fn;
          },
          removeSettingsChangeListener: removeMock,
        },
        data: {
          getItem: (k) => dataStore.get(k) ?? null,
          setItem: (k, v) => {
            dataStore.set(k, v);
          },
          removeItem: (k) => {
            dataStore.delete(k);
          },
        },
      }),
    });

    await platform.init();
    expect(initMock).toHaveBeenCalledTimes(1);
    expect(platform.id).toBe('crazygames');
    expect(platform.isMobile()).toBe(true);
    expect(platform.getLanguage()).toBe('tr');
    expect(platform.isAudioMuted()).toBe(true);

    // Deduped gameplayStart / gameplayStop.
    platform.gameplayStart();
    platform.gameplayStart();
    expect(startMock).toHaveBeenCalledTimes(1);
    platform.gameplayStop();
    platform.gameplayStop();
    expect(stopMock).toHaveBeenCalledTimes(1);

    // Mute listener propagates and cleans up.
    const seen: boolean[] = [];
    const unsub = platform.onMuteChange((m) => seen.push(m));
    listenerHolder.fn?.({ muteAudio: false });
    listenerHolder.fn?.({ muteAudio: true });
    expect(seen).toEqual([false, true]);
    unsub();
    expect(removeMock).toHaveBeenCalledTimes(1);

    platform.storageSet('psv_muted', '1');
    expect(platform.storageGet('psv_muted')).toBe('1');
    platform.storageRemove('psv_muted');
    expect(platform.storageGet('psv_muted')).toBeNull();
  });

  it('crazygames adapter waits for a delayed async SDK before calling init', async () => {
    const initMock = vi.fn().mockResolvedValue(undefined);
    let calls = 0;
    const platform = createCrazyGamesPlatform({
      waitForSdkMs: 300,
      pollIntervalMs: 10,
      getSdk: () => {
        calls += 1;
        if (calls < 4) {
          return undefined;
        }
        return { init: initMock };
      },
    });

    await platform.init();
    expect(calls).toBeGreaterThanOrEqual(4);
    expect(initMock).toHaveBeenCalledTimes(1);
  });

  it('crazygames adapter never throws when SDK is missing or failing', async () => {
    const missing = createCrazyGamesPlatform({ getSdk: () => undefined });
    await expect(missing.init()).resolves.toBeUndefined();
    expect(missing.isAudioMuted()).toBe(false);
    missing.gameplayStart();
    missing.gameplayStop();
    missing.storageSet('a', 'b');
    expect(missing.storageGet('a')).toBe('b');

    const broken = createCrazyGamesPlatform({
      getSdk: () => ({
        init: () => Promise.reject(new Error('SDK blocked')),
        game: {
          gameplayStart: () => {
            throw new Error('boom');
          },
          gameplayStop: () => {
            throw new Error('boom');
          },
          addSettingsChangeListener: () => {
            throw new Error('boom');
          },
        },
        data: {
          getItem: () => {
            throw new Error('blocked');
          },
          setItem: () => {
            throw new Error('blocked');
          },
          removeItem: () => {
            throw new Error('blocked');
          },
        },
      }),
    });

    await expect(broken.init()).resolves.toBeUndefined();
    expect(() => broken.gameplayStart()).not.toThrow();
    expect(() => broken.gameplayStop()).not.toThrow();
    expect(() => broken.onMuteChange(() => {})()).not.toThrow();
    expect(() => broken.storageSet('x', '1')).not.toThrow();
    expect(broken.storageGet('x')).toBe('1');
    expect(() => broken.storageRemove('x')).not.toThrow();
    expect(broken.storageGet('x')).toBeNull();
  });

  it('ios adapter works safely outside native WebView with haptics no-op and storage fallback', async () => {
    const p = createIosPlatform();
    await expect(p.init()).resolves.toBeUndefined();
    expect(p.id).toBe('ios');
    expect(p.isMobile()).toBe(true);
    expect(() => p.haptic?.('light')).not.toThrow();
    expect(() => p.haptic?.('medium')).not.toThrow();
    expect(() => p.haptic?.('heavy')).not.toThrow();
    expect(() => p.haptic?.('success')).not.toThrow();
    p.storageSet('ios_k', 'ios_v');
    expect(p.storageGet('ios_k')).toBe('ios_v');
    p.storageRemove('ios_k');
    expect(p.storageGet('ios_k')).toBeNull();
  });
});
