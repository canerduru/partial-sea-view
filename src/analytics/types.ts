import type { PlatformId } from '../platform/types';

export type ConsentState = 'unset' | 'granted' | 'denied';
export type QualityLevel = 'high' | 'medium' | 'low';
export type InputType = 'mouse' | 'touch';

export type AnalyticsEventName =
  | 'game_ready'
  | 'first_hit'
  | 'view_reached'
  | 'upgrade_bought'
  | 'ending_chosen'
  | 'full_game_interest'
  | 'session_end'
  | 'client_error';

export type AnalyticsPropValue = string | number | boolean | null;
export type AnalyticsProps = Record<string, AnalyticsPropValue>;

export interface AnalyticsCommonProps {
  build_version: string;
  platform: PlatformId;
  seed: number;
  language: 'en' | 'tr';
  input_type?: InputType;
  new_or_returning?: 'new' | 'returning';
  utm_source?: string;
}

export interface AnalyticsEventRecord {
  id: number;
  timestampMs: number;
  name: AnalyticsEventName;
  props: AnalyticsProps;
  delivery: 'sent' | 'queued' | 'local_only' | 'suppressed';
}

export interface AnalyticsAdapter {
  initLazy(): void;
  getConsent(): ConsentState;
  setConsent(state: 'granted' | 'denied'): void;
  requiresConsentPrompt(): boolean;
  isInternal(): boolean;
  isNetworkEnabled(): boolean;
  setLanguage(lang: 'en' | 'tr'): void;
  track(event: AnalyticsEventName, props?: AnalyticsProps): void;
  flushSessionEnd(props: AnalyticsProps): void;
  subscribeDebug(listener: (record: AnalyticsEventRecord) => void): () => void;
  getDebugHistory(): readonly AnalyticsEventRecord[];
  dispose(): void;
}
