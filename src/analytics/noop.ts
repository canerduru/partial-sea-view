import type {
  AnalyticsAdapter,
  AnalyticsEventName,
  AnalyticsEventRecord,
  AnalyticsProps,
  ConsentState,
} from './types';

/**
 * No-op analytics adapter used in tests or when analytics is disabled.
 */
export function createNoopAnalytics(): AnalyticsAdapter {
  let consent: ConsentState = 'denied';
  let nextId = 1;
  const history: AnalyticsEventRecord[] = [];
  const listeners = new Set<(record: AnalyticsEventRecord) => void>();

  function emit(name: AnalyticsEventName, props: AnalyticsProps = {}): void {
    const record: AnalyticsEventRecord = {
      id: nextId,
      timestampMs: Date.now(),
      name,
      props,
      delivery: 'suppressed',
    };
    nextId += 1;
    history.push(record);
    if (history.length > 50) {
      history.shift();
    }
    for (const listener of listeners) {
      listener(record);
    }
  }

  return {
    initLazy(): void {
      // Intentionally empty.
    },
    getConsent(): ConsentState {
      return consent;
    },
    setConsent(state: 'granted' | 'denied'): void {
      consent = state;
    },
    requiresConsentPrompt(): boolean {
      return false;
    },
    isInternal(): boolean {
      return false;
    },
    isNetworkEnabled(): boolean {
      return false;
    },
    setLanguage(): void {
      // Intentionally empty.
    },
    track(event: AnalyticsEventName, props?: AnalyticsProps): void {
      emit(event, props);
    },
    flushSessionEnd(props: AnalyticsProps): void {
      emit('session_end', props);
    },
    subscribeDebug(listener: (record: AnalyticsEventRecord) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getDebugHistory(): readonly AnalyticsEventRecord[] {
      return history;
    },
    dispose(): void {
      listeners.clear();
    },
  };
}
