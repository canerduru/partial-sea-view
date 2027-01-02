import { createCrazyGamesPlatform } from './crazygames';
import { createIosPlatform } from './ios';
import { createItchPlatform } from './itch';
import { createStandalonePlatform } from './standalone';
import type { PlatformAdapter, PlatformId } from './types';

function resolvePlatformId(explicit?: PlatformId): PlatformId {
  if (
    explicit === 'web' ||
    explicit === 'itch' ||
    explicit === 'crazygames' ||
    explicit === 'ios'
  ) {
    return explicit;
  }
  const envVal = (import.meta.env.VITE_PLATFORM || '').trim().toLowerCase();
  if (envVal === 'itch' || envVal === 'crazygames' || envVal === 'ios') {
    return envVal;
  }
  if (
    typeof window !== 'undefined' &&
    (
      window as Window & {
        Capacitor?: { isNativePlatform?: () => boolean };
      }
    ).Capacitor?.isNativePlatform?.() === true
  ) {
    return 'ios';
  }
  return 'web';
}

export function createPlatform(platformId?: PlatformId): PlatformAdapter {
  const id = resolvePlatformId(platformId);
  if (id === 'ios') {
    return createIosPlatform();
  }
  if (id === 'crazygames') {
    return createCrazyGamesPlatform();
  }
  if (id === 'itch') {
    return createItchPlatform();
  }
  return createStandalonePlatform();
}

export type { HapticStyle, PlatformAdapter, PlatformId } from './types';
