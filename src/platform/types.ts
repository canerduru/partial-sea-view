export type PlatformId = 'web' | 'itch' | 'crazygames';

export interface PlatformAdapter {
  readonly id: PlatformId;
  isMobile(): boolean;
  getLanguage(): 'en' | 'tr';
  storageGet(key: string): string | null;
  storageSet(key: string, value: string): void;
  gameplayStart(): void;
  gameplayStop(): void;
}
