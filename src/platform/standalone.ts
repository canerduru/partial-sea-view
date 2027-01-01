import type { PlatformAdapter } from './types';
import { createWebPlatformBase } from './webStorage';

/**
 * Standalone web adapter with safe localStorage + in-memory fallback.
 */
export function createStandalonePlatform(): PlatformAdapter {
  return createWebPlatformBase('web');
}
