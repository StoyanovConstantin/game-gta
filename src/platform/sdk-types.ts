/**
 * Minimal typings for the parts of the Yandex Games SDK we use.
 * Kept local on purpose: no runtime or type dependency on the platform package.
 */

export {};

declare global {
  interface Window {
    YaGames?: YaGamesFactory;
    __NO_SDK?: boolean;
    __SDK_MOCK?: boolean;
    __game?: unknown;
  }
}

export interface YaGamesFactory {
  init(options?: { signed?: boolean }): Promise<YandexSdk>;
}

export interface YandexAdvCallbacks {
  onOpen?: () => void;
  onClose?: (wasShown: boolean) => void;
  onError?: (error: unknown) => void;
  onRewarded?: () => void;
}

export interface YandexAdv {
  showFullscreenAdv(options?: { callbacks?: YandexAdvCallbacks }): void;
  showRewardedVideo(options?: { callbacks?: YandexAdvCallbacks }): void;
  getBannerAdvStatus(): Promise<{ stickyAdvIsShowing: boolean; reason?: string }>;
  showBannerAdv(): Promise<unknown>;
  hideBannerAdv(): Promise<unknown>;
}

export interface YandexPlayer {
  isAuthorized(): boolean;
  getUniqueID(): string;
  getPublicName?(): string;
  getMode?(): string;
  getData(keys?: string[]): Promise<Record<string, unknown>>;
  setData(data: Record<string, unknown>, flush?: boolean): Promise<void>;
  getStats(keys?: string[]): Promise<Record<string, number>>;
  setStats(stats: Record<string, number>): Promise<void>;
  incrementStats(stats: Record<string, number>): Promise<void>;
  getPayingStatus?(): string;
}

export interface YandexLeaderboardEntry {
  rank: number;
  score: number;
  player?: {
    uniqueID?: string;
    publicName?: string;
    getAvatarSrc?: (size?: string) => string;
  };
}

export interface YandexLeaderboardResult {
  entries: YandexLeaderboardEntry[];
  userRank?: number;
}

export interface YandexLeaderboards {
  setScore(name: string, score: number, extraData?: string): Promise<void>;
  getPlayerEntry(name: string): Promise<YandexLeaderboardResult | null>;
  getEntries(
    name: string,
    options?: { quantityTop?: number; quantityAround?: number; includeUser?: boolean },
  ): Promise<YandexLeaderboardResult>;
}

export interface YandexSdk {
  environment: {
    i18n: { lang: string };
    app: { id: string };
  };
  features?: {
    LoadingAPI?: { ready(): void };
    GameplayAPI?: { start(): void; stop(): void };
  };
  adv?: YandexAdv;
  auth?: { openAuthDialog(): Promise<void> };
  leaderboards?: YandexLeaderboards;
  getPlayer(options?: { scopes?: boolean }): Promise<YandexPlayer>;
  getStorage(): Promise<Storage>;
  getPayments?(): Promise<unknown>;
  isAvailableMethod?(name: string): Promise<boolean>;
  serverTime?(): Promise<number>;
  on(event: string, callback: () => void): void;
  off(event: string, callback: () => void): void;
}
