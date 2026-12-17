export interface KVStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type PlatformKind = 'yandex' | 'offline';

export interface LeaderboardEntry {
  rank: number;
  name: string;
  score: number;
  isPlayer: boolean;
}

/** Snapshot returned by the platform. Unavailable means "use the local board". */
export interface LeaderboardSnapshot {
  entries: LeaderboardEntry[];
  playerRank: number | null;
  available: boolean;
}

/**
 * Everything the game is allowed to ask the platform.
 * `src/platform/**` is the only place that may touch the Yandex SDK.
 */
export interface IPlatform {
  readonly kind: PlatformKind;

  init(): Promise<void>;
  dispose(): void;

  /** LoadingAPI.ready() — call only when the menu is fully interactive. */
  ready(): void;
  startGameplay(): void;
  stopGameplay(): void;

  onPause(callback: () => void): () => void;
  onResume(callback: () => void): () => void;

  getLang(): string;
  isAuthorized(): boolean;
  login(): Promise<boolean>;
  getPlayerName(): string;
  getPlayerId(): string;

  loadCloudData(): Promise<Record<string, unknown> | null>;
  saveCloudData(data: Record<string, unknown>, flush?: boolean): Promise<void>;
  submitStats(stats: Record<string, number>): Promise<void>;

  showInterstitial(): Promise<boolean>;
  showRewarded(): Promise<boolean>;

  getLeaderboard(name: string): Promise<LeaderboardSnapshot>;
  submitLeaderboardScore(name: string, score: number): Promise<boolean>;

  isBannerVisible(): boolean;
  getBannerHeight(): number;
  refreshBanner(): Promise<void>;
  showBanner(): Promise<boolean>;
  hideBanner(): Promise<void>;

  getStorage(): KVStorage;
}
