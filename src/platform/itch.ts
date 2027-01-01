import type { PlatformAdapter } from './types';
import { createWebPlatformBase } from './webStorage';

/**
 * itch.io iframe adapter with safe localStorage + in-memory fallback.
 */
export function createItchPlatform(): PlatformAdapter {
  return createWebPlatformBase('itch');
}
