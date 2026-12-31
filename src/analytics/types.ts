export type AnalyticsProps = Record<string, string | number | boolean | null>;

export interface AnalyticsAdapter {
  track(event: string, props?: AnalyticsProps): void;
  setConsent(allowed: boolean): void;
  flush(): void;
}
