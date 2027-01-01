export type PlatformId = 'web' | 'itch' | 'crazygames';

export interface PlatformAdapter {
  readonly id: PlatformId;
  init(): Promise<void>;
  isMobile(): boolean;
  getLanguage(): 'en' | 'tr';
  isAudioMuted(): boolean;
  onMuteChange(listener: (muted: boolean) => void): () => void;
  storageGet(key: string): string | null;
  storageSet(key: string, value: string): void;
  storageRemove(key: string): void;
  gameplayStart(): void;
  gameplayStop(): void;
}
