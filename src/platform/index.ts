import { createCrazyGamesPlatform } from './crazygames';
import { createItchPlatform } from './itch';
import { createStandalonePlatform } from './standalone';
import type { PlatformAdapter, PlatformId } from './types';

function resolvePlatformId(explicit?: PlatformId): PlatformId {
  if (explicit === 'web' || explicit === 'itch' || explicit === 'crazygames') {
    return explicit;
  }
  const envVal = (import.meta.env.VITE_PLATFORM || '').trim().toLowerCase();
  if (envVal === 'itch' || envVal === 'crazygames') {
    return envVal;
  }
  return 'web';
}

export function createPlatform(platformId?: PlatformId): PlatformAdapter {
  const id = resolvePlatformId(platformId);
  if (id === 'crazygames') {
    return createCrazyGamesPlatform();
  }
  if (id === 'itch') {
    return createItchPlatform();
  }
  return createStandalonePlatform();
}

export type { PlatformAdapter, PlatformId } from './types';
