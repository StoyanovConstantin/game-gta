import type {
  IPlatform,
  KVStorage,
  LeaderboardSnapshot,
  PlatformKind,
} from '../platform/types';

function memoryStorage(): KVStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

/** Test double for the whole platform contract; no SDK and no DOM. */
export class FakePlatform implements IPlatform {
  readonly kind: PlatformKind;

  readonly storage: KVStorage = memoryStorage();

  cloudData: Record<string, unknown> | null = null;
  cloudWrites: Array<{ data: Record<string, unknown>; flush: boolean }> = [];
  stats: Array<Record<string, number>> = [];

  authorized = false;
  loginResult = true;
  playerNameValue = 'Tester';
  playerIdValue = 'tester-1';

  adsResult = true;
  interstitialCalls = 0;
  rewardedCalls = 0;

  board: LeaderboardSnapshot = { entries: [], playerRank: null, available: false };
  submitted: Array<{ name: string; score: number }> = [];
  submitResult = true;

  bannerVisible = false;
  readyCalls = 0;
  gameplayStarts = 0;
  gameplayStops = 0;

  constructor(kind: PlatformKind = 'offline') {
    this.kind = kind;
  }

  async init(): Promise<void> {}
  dispose(): void {}
  ready(): void {
    this.readyCalls += 1;
  }
  startGameplay(): void {
    this.gameplayStarts += 1;
  }
  stopGameplay(): void {
    this.gameplayStops += 1;
  }
  onPause(): () => void {
    return () => undefined;
  }
  onResume(): () => void {
    return () => undefined;
  }
  getLang(): string {
    return 'en';
  }
  isAuthorized(): boolean {
    return this.authorized;
  }
  async login(): Promise<boolean> {
    this.authorized = this.loginResult;
    return this.loginResult;
  }
  getPlayerName(): string {
    return this.playerNameValue;
  }
  getPlayerId(): string {
    return this.playerIdValue;
  }
  async loadCloudData(): Promise<Record<string, unknown> | null> {
    return this.cloudData;
  }
  async saveCloudData(data: Record<string, unknown>, flush = false): Promise<void> {
    this.cloudWrites.push({ data, flush });
    this.cloudData = data;
  }
  async submitStats(stats: Record<string, number>): Promise<void> {
    this.stats.push(stats);
  }
  async showInterstitial(): Promise<boolean> {
    this.interstitialCalls += 1;
    return this.adsResult;
  }
  async showRewarded(): Promise<boolean> {
    this.rewardedCalls += 1;
    return this.adsResult;
  }
  async getLeaderboard(): Promise<LeaderboardSnapshot> {
    return this.board;
  }
  async submitLeaderboardScore(name: string, score: number): Promise<boolean> {
    this.submitted.push({ name, score });
    return this.submitResult;
  }
  isBannerVisible(): boolean {
    return this.bannerVisible;
  }
  getBannerHeight(): number {
    return this.bannerVisible ? 50 : 0;
  }
  async refreshBanner(): Promise<void> {}
  async showBanner(): Promise<boolean> {
    return this.bannerVisible;
  }
  async hideBanner(): Promise<void> {
    this.bannerVisible = false;
  }
  getStorage(): KVStorage {
    return this.storage;
  }
}
