import type { AnalyticsAdapter } from './types';

/**
 * No-op analytics adapter used for M0 and when analytics is disabled/blocked.
 */
export function createNoopAnalytics(): AnalyticsAdapter {
  return {
    track(): void {
      // Intentionally empty.
    },
    setConsent(): void {
      // Intentionally empty.
    },
    flush(): void {
      // Intentionally empty.
    },
  };
}
