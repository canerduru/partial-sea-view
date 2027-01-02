import { Capacitor } from '@capacitor/core';
import type { HapticStyle, PlatformAdapter } from './types';
import { createWebPlatformBase } from './webStorage';

function isNativeBridgeAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Native Capacitor iOS adapter.
 * Hides the status bar for true edge-to-edge fullscreen and fires Taptic
 * Engine haptics on wall impacts, collapses, upgrades, and endings.
 * Safe to instantiate in web/Node environments without throwing.
 */
export function createIosPlatform(): PlatformAdapter {
  const base = createWebPlatformBase('ios');
  let hapticsPromise: Promise<typeof import('@capacitor/haptics') | null> | null =
    null;

  function loadHaptics(): Promise<typeof import('@capacitor/haptics') | null> {
    if (!isNativeBridgeAvailable()) {
      return Promise.resolve(null);
    }
    if (!hapticsPromise) {
      hapticsPromise = import('@capacitor/haptics').catch(() => null);
    }
    return hapticsPromise;
  }

  return {
    ...base,
    async init(): Promise<void> {
      if (!isNativeBridgeAvailable()) {
        return;
      }
      try {
        const { StatusBar } = await import('@capacitor/status-bar');
        await StatusBar.setOverlaysWebView({ overlay: true });
        await StatusBar.hide();
      } catch {
        // Keep launch resilient if StatusBar plugin is unavailable.
      }
    },
    isMobile(): boolean {
      return true;
    },
    haptic(style: HapticStyle): void {
      if (!isNativeBridgeAvailable()) {
        return;
      }
      void loadHaptics().then((mod) => {
        if (!mod) return;
        const { Haptics, ImpactStyle, NotificationType } = mod;
        try {
          if (style === 'success') {
            void Haptics.notification({ type: NotificationType.Success }).catch(
              () => {}
            );
          } else {
            const impact =
              style === 'heavy'
                ? ImpactStyle.Heavy
                : style === 'medium'
                  ? ImpactStyle.Medium
                  : ImpactStyle.Light;
            void Haptics.impact({ style: impact }).catch(() => {});
          }
        } catch {
          // Ignore haptic errors on unsupported devices.
        }
      });
    },
  };
}
