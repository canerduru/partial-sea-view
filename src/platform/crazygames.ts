import type { PlatformAdapter } from './types';

interface CrazyGamesSettings {
  muteAudio?: boolean;
}

interface CrazyGamesSystemInfo {
  countryCode?: string;
  device?: {
    type?: string;
  };
}

interface CrazyGamesSdkV3 {
  init?: () => Promise<void> | void;
  user?: {
    systemInfo?: CrazyGamesSystemInfo;
  };
  game?: {
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    settings?: CrazyGamesSettings;
    addSettingsChangeListener?: (
      listener: (settings: CrazyGamesSettings) => void
    ) => void;
    removeSettingsChangeListener?: (
      listener: (settings: CrazyGamesSettings) => void
    ) => void;
  };
  data?: {
    getItem?: (key: string) => string | null;
    setItem?: (key: string, value: string) => void;
    removeItem?: (key: string) => void;
  };
}

declare global {
  interface Window {
    CrazyGames?: {
      SDK?: CrazyGamesSdkV3;
    };
  }
}

export interface CrazyGamesPlatformOptions {
  initTimeoutMs?: number;
  waitForSdkMs?: number;
  pollIntervalMs?: number;
  getSdk?: () => CrazyGamesSdkV3 | undefined;
}

function findCrazyGamesScriptElement(): HTMLScriptElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const scripts = document.querySelectorAll<HTMLScriptElement>('script[src]');
  for (const script of scripts) {
    if (script.src.includes('crazygames-sdk')) {
      return script;
    }
  }
  return null;
}

/**
 * CrazyGames SDK v3 adapter.
 * Every SDK call is guarded in try/catch and falls back cleanly if the SDK
 * fails to load, is blocked, or times out.
 */
export function createCrazyGamesPlatform(
  options: CrazyGamesPlatformOptions = {}
): PlatformAdapter {
  const initTimeoutMs = options.initTimeoutMs ?? 2500;
  const pollIntervalMs = options.pollIntervalMs ?? 40;
  const getSdk =
    options.getSdk ??
    (() => (typeof window !== 'undefined' ? window.CrazyGames?.SDK : undefined));
  const memoryStorage = new Map<string, string>();
  let gameplayActive = false;

  async function waitForSdk(): Promise<CrazyGamesSdkV3 | undefined> {
    const immediate = getSdk();
    if (immediate) {
      return immediate;
    }

    const scriptEl = findCrazyGamesScriptElement();
    if (!scriptEl && options.waitForSdkMs === undefined) {
      return undefined;
    }

    const waitMs = options.waitForSdkMs ?? initTimeoutMs;
    return await new Promise<CrazyGamesSdkV3 | undefined>((resolve) => {
      let settled = false;
      let pollId: ReturnType<typeof globalThis.setInterval> | null = null;
      let timeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;

      const finish = (result: CrazyGamesSdkV3 | undefined): void => {
        if (settled) return;
        settled = true;
        if (pollId !== null) globalThis.clearInterval(pollId);
        if (timeoutId !== null) globalThis.clearTimeout(timeoutId);
        if (scriptEl) {
          scriptEl.removeEventListener('load', onLoad);
          scriptEl.removeEventListener('error', onError);
        }
        resolve(result);
      };

      const onLoad = (): void => {
        finish(getSdk());
      };

      const onError = (): void => {
        finish(undefined);
      };

      if (scriptEl) {
        scriptEl.addEventListener('load', onLoad, { once: true });
        scriptEl.addEventListener('error', onError, { once: true });
      }

      pollId = globalThis.setInterval(() => {
        const sdk = getSdk();
        if (sdk) {
          finish(sdk);
        }
      }, pollIntervalMs);

      timeoutId = globalThis.setTimeout(() => {
        finish(getSdk());
      }, waitMs);
    });
  }

  async function init(): Promise<void> {
    const sdk = await waitForSdk();
    if (!sdk || typeof sdk.init !== 'function') {
      return;
    }

    let timeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;
    try {
      await Promise.race([
        Promise.resolve(sdk.init()),
        new Promise<void>((resolve) => {
          timeoutId = globalThis.setTimeout(resolve, initTimeoutMs);
        }),
      ]);
    } catch {
      // Never block or crash gameplay when the portal SDK fails.
    } finally {
      if (timeoutId !== null) {
        globalThis.clearTimeout(timeoutId);
      }
    }
  }

  function isMobile(): boolean {
    try {
      const deviceType = getSdk()?.user?.systemInfo?.device?.type?.toLowerCase();
      if (deviceType === 'mobile' || deviceType === 'tablet') {
        return true;
      }
      if (deviceType === 'desktop') {
        return false;
      }
    } catch {
      // Fall back to viewport/pointer detection.
    }
    const coarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const narrowViewport =
      typeof window !== 'undefined' && window.innerWidth <= 820;
    return coarsePointer || narrowViewport;
  }

  function getLanguage(): 'en' | 'tr' {
    try {
      const country = getSdk()?.user?.systemInfo?.countryCode?.toUpperCase();
      if (country === 'TR') {
        return 'tr';
      }
    } catch {
      // Fall back to browser language.
    }
    const lang =
      typeof navigator !== 'undefined' ? navigator.language.toLowerCase() : 'en';
    return lang.startsWith('tr') ? 'tr' : 'en';
  }

  function isAudioMuted(): boolean {
    try {
      return Boolean(getSdk()?.game?.settings?.muteAudio);
    } catch {
      return false;
    }
  }

  function onMuteChange(listener: (muted: boolean) => void): () => void {
    const sdk = getSdk();
    const game = sdk?.game;
    if (!game || typeof game.addSettingsChangeListener !== 'function') {
      return () => {};
    }

    const wrapped = (settings: CrazyGamesSettings): void => {
      if (typeof settings?.muteAudio === 'boolean') {
        listener(settings.muteAudio);
      }
    };

    try {
      game.addSettingsChangeListener(wrapped);
    } catch {
      return () => {};
    }

    return () => {
      try {
        game.removeSettingsChangeListener?.(wrapped);
      } catch {
        // Ignore teardown errors if SDK detached.
      }
    };
  }

  function storageGet(key: string): string | null {
    try {
      const sdkVal = getSdk()?.data?.getItem?.(key);
      if (typeof sdkVal === 'string') {
        return sdkVal;
      }
    } catch {
      // Fall through to localStorage / memory.
    }
    try {
      const value = window.localStorage.getItem(key);
      if (value !== null) {
        return value;
      }
    } catch {
      // Fall back to memory.
    }
    return memoryStorage.get(key) ?? null;
  }

  function storageSet(key: string, value: string): void {
    memoryStorage.set(key, value);
    try {
      getSdk()?.data?.setItem?.(key, value);
    } catch {
      // Ignore SDK storage errors.
    }
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Keep value in memory only.
    }
  }

  function storageRemove(key: string): void {
    memoryStorage.delete(key);
    try {
      getSdk()?.data?.removeItem?.(key);
    } catch {
      // Ignore SDK storage errors.
    }
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore blocked storage.
    }
  }

  function gameplayStart(): void {
    if (gameplayActive) return;
    gameplayActive = true;
    try {
      getSdk()?.game?.gameplayStart?.();
    } catch {
      // Ignore SDK errors.
    }
  }

  function gameplayStop(): void {
    if (!gameplayActive) return;
    gameplayActive = false;
    try {
      getSdk()?.game?.gameplayStop?.();
    } catch {
      // Ignore SDK errors.
    }
  }

  return {
    id: 'crazygames',
    init,
    isMobile,
    getLanguage,
    isAudioMuted,
    onMuteChange,
    storageGet,
    storageSet,
    storageRemove,
    gameplayStart,
    gameplayStop,
  };
}
