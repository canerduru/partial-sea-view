import type { PlatformAdapter } from './types';

/**
 * itch.io iframe adapter.
 * Uses relative paths only and wraps localStorage in try/catch with an
 * in-memory fallback because third-party iframe storage may be blocked.
 */
export function createItchPlatform(): PlatformAdapter {
  const memoryStorage = new Map<string, string>();

  function isMobile(): boolean {
    const coarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const narrowViewport =
      typeof window !== 'undefined' && window.innerWidth <= 820;
    return coarsePointer || narrowViewport;
  }

  function getLanguage(): 'en' | 'tr' {
    const lang =
      typeof navigator !== 'undefined' ? navigator.language.toLowerCase() : 'en';
    return lang.startsWith('tr') ? 'tr' : 'en';
  }

  function storageGet(key: string): string | null {
    try {
      const value = window.localStorage.getItem(key);
      if (value !== null) {
        return value;
      }
    } catch {
      // Blocked iframe storage falls back cleanly to memory.
    }
    return memoryStorage.get(key) ?? null;
  }

  function storageSet(key: string, value: string): void {
    memoryStorage.set(key, value);
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Keep value in memory only.
    }
  }

  function storageRemove(key: string): void {
    memoryStorage.delete(key);
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore blocked storage.
    }
  }

  return {
    id: 'itch',
    async init(): Promise<void> {
      // No external SDK required for itch.io HTML5 embeds.
    },
    isMobile,
    getLanguage,
    isAudioMuted: () => false,
    onMuteChange: () => () => {},
    storageGet,
    storageSet,
    storageRemove,
    gameplayStart(): void {
      // No-op on itch.io.
    },
    gameplayStop(): void {
      // No-op on itch.io.
    },
  };
}
