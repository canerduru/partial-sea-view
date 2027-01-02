/**
 * Lazy-loaded PostHog Cloud EU adapter behind the AnalyticsAdapter interface.
 *
 * Privacy rules:
 * - On standalone 'web', uses cookieless_mode: 'on_reject'. No browser storage
 *   is written unless the player explicitly chooses Yes ('granted').
 * - Starting to break the wall before choosing treats consent as 'denied'
 *   (cookieless daily anonymous count, zero storage written).
 * - On portal builds ('itch', 'crazygames'), uses cookieless_mode: 'always' and
 *   person_profiles: 'never'.
 * - `new_or_returning` is attached ONLY when consent === 'granted'.
 * - Local dev, ?internal=1, and automated bots send zero network requests.
 * - posthog-js is dynamically imported only AFTER first hit is possible (initLazy).
 */

import type { PlatformAdapter } from '../platform/types';
import type {
  AnalyticsAdapter,
  AnalyticsEventName,
  AnalyticsEventRecord,
  AnalyticsProps,
  ConsentState,
  InputType,
} from './types';

export interface PostHogAnalyticsOptions {
  platform: PlatformAdapter;
  seed: number;
  language: 'en' | 'tr';
  buildVersion: string;
  inputType?: InputType;
  posthogKey?: string;
  posthogHost?: string;
  isDev?: boolean;
  search?: string;
  hostname?: string;
  webdriver?: boolean;
}

const CONSENT_STORAGE_KEY = 'psv_analytics_consent';
const SEEN_STORAGE_KEY = 'psv_seen_before';
const INTERNAL_STORAGE_KEY = 'psv_internal';

function sanitizeUtmSource(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return cleaned.length > 0 ? cleaned : undefined;
}

interface PostHogLike {
  init(key: string, config: Record<string, unknown>): void;
  capture(
    event: string,
    props?: Record<string, unknown>,
    options?: Record<string, unknown>
  ): void;
  opt_in_capturing(): void;
  opt_out_capturing(): void;
}

export function createPostHogAnalytics(
  options: PostHogAnalyticsOptions
): AnalyticsAdapter {
  const { platform, seed, buildVersion, inputType, posthogKey } = options;
  const posthogHost = options.posthogHost || 'https://eu.i.posthog.com';
  const isWeb = platform.id === 'web';
  let language: 'en' | 'tr' = options.language;

  const searchStr =
    options.search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const hostname =
    options.hostname ??
    (typeof window !== 'undefined' ? window.location.hostname : 'localhost');
  const webdriver =
    options.webdriver ??
    (typeof navigator !== 'undefined' ? navigator.webdriver === true : false);
  const isDev = options.isDev ?? false;

  const params = new URLSearchParams(searchStr);

  // Explicit internal browser exclusion (?internal=1).
  const internalParam = params.get('internal');
  if (internalParam === '1') {
    platform.storageSet(INTERNAL_STORAGE_KEY, '1');
  } else if (internalParam === '0') {
    platform.storageSet(INTERNAL_STORAGE_KEY, '0');
  }
  const internal = platform.storageGet(INTERNAL_STORAGE_KEY) === '1';

  const forceTrack = params.get('force_track') === '1';
  const isLocalHost =
    platform.id !== 'ios' &&
    (hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0');
  const networkEnabled =
    Boolean(posthogKey && posthogKey.trim().length > 0) &&
    !internal &&
    !webdriver &&
    (forceTrack || (!isDev && !isLocalHost));

  const utmSource = sanitizeUtmSource(params.get('utm_source'));

  let consent: ConsentState = isWeb ? 'unset' : 'denied';
  let returningStatus: 'new' | 'returning' | undefined;

  if (isWeb) {
    const saved = platform.storageGet(CONSENT_STORAGE_KEY);
    if (saved === 'granted') {
      consent = 'granted';
      if (platform.storageGet(SEEN_STORAGE_KEY) === '1') {
        returningStatus = 'returning';
      } else {
        returningStatus = 'new';
        platform.storageSet(SEEN_STORAGE_KEY, '1');
      }
    }
  }

  let sdk: PostHogLike | null = null;
  let sdkInitStarted = false;
  let disposed = false;
  let initTimer: number | null = null;
  let nextEventId = 1;
  const debugHistory: AnalyticsEventRecord[] = [];
  const listeners = new Set<(record: AnalyticsEventRecord) => void>();
  const pendingQueue: Array<{
    name: AnalyticsEventName;
    props: AnalyticsProps;
    useBeacon: boolean;
  }> = [];

  function buildFullProps(extra: AnalyticsProps = {}): AnalyticsProps {
    const merged: AnalyticsProps = {
      build_version: buildVersion,
      platform: platform.id,
      seed,
      language,
      ...extra,
    };
    if (inputType) {
      merged.input_type = inputType;
    }
    if (utmSource) {
      merged.utm_source = utmSource;
    }
    if (consent === 'granted' && returningStatus) {
      merged.new_or_returning = returningStatus;
    }
    return merged;
  }

  function recordDebug(
    name: AnalyticsEventName,
    props: AnalyticsProps,
    delivery: AnalyticsEventRecord['delivery']
  ): void {
    const entry: AnalyticsEventRecord = {
      id: nextEventId,
      timestampMs: Date.now(),
      name,
      props,
      delivery,
    };
    nextEventId += 1;
    debugHistory.push(entry);
    if (debugHistory.length > 60) {
      debugHistory.shift();
    }
    for (const listener of listeners) {
      listener(entry);
    }
  }

  function sendToSdk(
    name: AnalyticsEventName,
    props: AnalyticsProps,
    useBeacon: boolean
  ): boolean {
    if (!sdk || !networkEnabled) {
      return false;
    }
    try {
      sdk.capture(
        name,
        props,
        useBeacon ? { transport: 'sendBeacon' } : undefined
      );
      return true;
    } catch {
      return false;
    }
  }

  function flushQueue(): void {
    if (!sdk || !networkEnabled || consent === 'unset') {
      return;
    }
    while (pendingQueue.length > 0) {
      const item = pendingQueue.shift()!;
      const full = buildFullProps(item.props);
      sendToSdk(item.name, full, item.useBeacon);
    }
  }

  function initLazy(): void {
    if (sdkInitStarted || !networkEnabled || !posthogKey) {
      return;
    }
    sdkInitStarted = true;

    const boot = (): void => {
      import('posthog-js')
        .then((mod) => {
          if (disposed) {
            return;
          }
          const client = (mod.default ?? mod) as unknown as PostHogLike;
          client.init(posthogKey, {
            api_host: posthogHost,
            cookieless_mode: isWeb ? 'on_reject' : 'always',
            person_profiles: isWeb ? 'identified_only' : 'never',
            autocapture: false,
            capture_pageview: false,
            capture_pageleave: false,
            disable_session_recording: true,
            persistence: 'localStorage+cookie',
          });
          sdk = client;

          if (consent === 'granted') {
            client.opt_in_capturing();
          } else if (consent === 'denied') {
            client.opt_out_capturing();
          }
          flushQueue();
        })
        .catch(() => {
          // Blocked by adblocker or offline: silently stay local-only.
          sdk = null;
        });
    };

    if (typeof window !== 'undefined') {
      initTimer = window.setTimeout(boot, 0);
    } else {
      boot();
    }
  }

  function setConsent(state: 'granted' | 'denied'): void {
    if (!isWeb) {
      // Portals stay permanently cookieless.
      consent = 'denied';
      return;
    }

    consent = state;
    if (state === 'granted') {
      platform.storageSet(CONSENT_STORAGE_KEY, 'granted');
      if (!returningStatus) {
        if (platform.storageGet(SEEN_STORAGE_KEY) === '1') {
          returningStatus = 'returning';
        } else {
          returningStatus = 'new';
          platform.storageSet(SEEN_STORAGE_KEY, '1');
        }
      }
      try {
        sdk?.opt_in_capturing();
      } catch {
        // Ignore SDK failure.
      }
    } else {
      // Revoke persisted consent & seen flag immediately (GDPR/KVKK).
      platform.storageRemove(CONSENT_STORAGE_KEY);
      platform.storageRemove(SEEN_STORAGE_KEY);
      returningStatus = undefined;
      try {
        sdk?.opt_out_capturing();
      } catch {
        // Ignore SDK failure.
      }
    }

    flushQueue();
  }

  function track(event: AnalyticsEventName, props: AnalyticsProps = {}): void {
    const fullProps = buildFullProps(props);

    if (!networkEnabled) {
      recordDebug(event, fullProps, 'local_only');
      return;
    }

    if (consent === 'unset' || !sdk) {
      pendingQueue.push({ name: event, props, useBeacon: false });
      recordDebug(event, fullProps, 'queued');
      return;
    }

    const ok = sendToSdk(event, fullProps, false);
    recordDebug(event, fullProps, ok ? 'sent' : 'suppressed');
  }

  function flushSessionEnd(props: AnalyticsProps): void {
    const fullProps = buildFullProps(props);

    if (!networkEnabled) {
      recordDebug('session_end', fullProps, 'local_only');
      return;
    }

    if (consent === 'unset' || !sdk) {
      pendingQueue.push({ name: 'session_end', props, useBeacon: true });
      recordDebug('session_end', fullProps, 'queued');
      return;
    }

    const ok = sendToSdk('session_end', fullProps, true);
    recordDebug('session_end', fullProps, ok ? 'sent' : 'suppressed');
  }

  function subscribeDebug(
    listener: (record: AnalyticsEventRecord) => void
  ): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function dispose(): void {
    disposed = true;
    if (initTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(initTimer);
      initTimer = null;
    }
    listeners.clear();
  }

  return {
    initLazy,
    getConsent: () => consent,
    setConsent,
    requiresConsentPrompt: () => isWeb && consent === 'unset',
    isInternal: () => internal,
    isNetworkEnabled: () => networkEnabled,
    setLanguage: (lang: 'en' | 'tr') => {
      language = lang;
    },
    track,
    flushSessionEnd,
    subscribeDebug,
    getDebugHistory: () => debugHistory,
    dispose,
  };
}
