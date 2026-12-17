import type { IPlatform, KVStorage, LeaderboardSnapshot } from './types';
import { localStorageAdapter } from './storage';

const CLOUD_KEY = 'sc.cloud.v1';
const STATS_KEY = 'sc.stats.v1';
const AD_DELAY_MS = 320;

type AdsMode = 'success' | 'cancel' | 'error';

function readAdsMode(): AdsMode {
  const value = new URLSearchParams(window.location.search).get('ads');
  return value === 'cancel' || value === 'error' ? value : 'success';
}

function readFlag(name: string): boolean {
  return new URLSearchParams(window.location.search).get(name) === '1';
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/** Fully playable fallback used in local dev, offline and when the SDK fails. */
export class OfflinePlatform implements IPlatform {
  readonly kind = 'offline' as const;

  private readonly storage: KVStorage = localStorageAdapter();
  private bannerVisible = false;

  async init(): Promise<void> {
    this.bannerVisible = readFlag('banner');
  }

  dispose(): void {
    // nothing to release
  }

  ready(): void {
    // no platform loader to dismiss
  }

  startGameplay(): void {
    // no analytics without the platform
  }

  stopGameplay(): void {
    // no analytics without the platform
  }

  onPause(): () => void {
    return () => undefined;
  }

  onResume(): () => void {
    return () => undefined;
  }

  getLang(): string {
    return (navigator.language || 'en').slice(0, 2).toLowerCase();
  }

  isAuthorized(): boolean {
    return false;
  }

  async login(): Promise<boolean> {
    return false;
  }

  getPlayerName(): string {
    return 'Guest';
  }

  getPlayerId(): string {
    return 'local';
  }

  async loadCloudData(): Promise<Record<string, unknown> | null> {
    try {
      const raw = this.storage.getItem(CLOUD_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  async saveCloudData(data: Record<string, unknown>): Promise<void> {
    try {
      this.storage.setItem(CLOUD_KEY, JSON.stringify(data));
    } catch {
      // storage full or disabled: non-fatal
    }
  }

  async submitStats(stats: Record<string, number>): Promise<void> {
    try {
      this.storage.setItem(STATS_KEY, JSON.stringify(stats));
    } catch {
      // non-fatal
    }
  }

  async showInterstitial(): Promise<boolean> {
    await delay(AD_DELAY_MS);
    return readAdsMode() === 'success';
  }

  async showRewarded(): Promise<boolean> {
    await delay(AD_DELAY_MS);
    return readAdsMode() === 'success';
  }

  async getLeaderboard(): Promise<LeaderboardSnapshot> {
    // No online board offline; the service renders a local benchmark instead.
    return { entries: [], playerRank: null, available: false };
  }

  async submitLeaderboardScore(): Promise<boolean> {
    return false;
  }

  isBannerVisible(): boolean {
    return this.bannerVisible;
  }

  getBannerHeight(): number {
    return this.bannerVisible ? 50 : 0;
  }

  async refreshBanner(): Promise<void> {
    this.bannerVisible = readFlag('banner');
  }

  async showBanner(): Promise<boolean> {
    this.bannerVisible = readFlag('banner');
    return this.bannerVisible;
  }

  async hideBanner(): Promise<void> {
    this.bannerVisible = false;
  }

  getStorage(): KVStorage {
    return this.storage;
  }
}
