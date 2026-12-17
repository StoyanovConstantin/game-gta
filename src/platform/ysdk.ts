import { withTimeout } from '../core/async';
import type { YandexAdvCallbacks, YandexPlayer, YandexSdk } from './sdk-types';
import { localStorageAdapter } from './storage';
import type { IPlatform, KVStorage, LeaderboardSnapshot } from './types';

const INIT_TIMEOUT_MS = 6_000;
/** Rewarded/fullscreen videos can run much longer than 20 s. */
const ADS_TIMEOUT_MS = 120_000;
const BANNER_HEIGHT = 50;

/**
 * Yandex Games implementation. Every call is guarded: if the SDK is missing or
 * misbehaves the game keeps running in offline mode (docs/yandex-sdk.md §5.3).
 */
export class YandexPlatform implements IPlatform {
  readonly kind = 'yandex' as const;

  private sdk: YandexSdk | null = null;
  private player: YandexPlayer | null = null;
  private storage: KVStorage = localStorageAdapter();

  private gameplayActive = false;
  private bannerVisible = false;

  private readonly pauseHandlers = new Set<() => void>();
  private readonly resumeHandlers = new Set<() => void>();

  private readonly handlePlatformPause = (): void => {
    for (const handler of [...this.pauseHandlers]) handler();
  };

  private readonly handlePlatformResume = (): void => {
    for (const handler of [...this.resumeHandlers]) handler();
  };

  async init(): Promise<void> {
    const factory = window.YaGames;
    if (!factory) throw new Error('YaGames SDK is not available');

    this.sdk = await withTimeout(factory.init(), INIT_TIMEOUT_MS, 'YaGames.init');

    try {
      this.player = await withTimeout(this.sdk.getPlayer(), INIT_TIMEOUT_MS, 'getPlayer');
    } catch (error) {
      console.warn('[sunset] getPlayer failed, guest mode only', error);
      this.player = null;
    }

    try {
      const storage = await withTimeout(this.sdk.getStorage(), INIT_TIMEOUT_MS, 'getStorage');
      this.storage = storage;
    } catch {
      // localStorage adapter stays in place
    }

    this.sdk.on('game_api_pause', this.handlePlatformPause);
    this.sdk.on('game_api_resume', this.handlePlatformResume);

    await this.refreshBanner();
  }

  dispose(): void {
    this.sdk?.off('game_api_pause', this.handlePlatformPause);
    this.sdk?.off('game_api_resume', this.handlePlatformResume);
    this.pauseHandlers.clear();
    this.resumeHandlers.clear();
    this.player = null;
    this.sdk = null;
  }

  ready(): void {
    this.sdk?.features?.LoadingAPI?.ready();
  }

  startGameplay(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    this.sdk?.features?.GameplayAPI?.start();
  }

  stopGameplay(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    this.sdk?.features?.GameplayAPI?.stop();
  }

  onPause(callback: () => void): () => void {
    this.pauseHandlers.add(callback);
    return () => this.pauseHandlers.delete(callback);
  }

  onResume(callback: () => void): () => void {
    this.resumeHandlers.add(callback);
    return () => this.resumeHandlers.delete(callback);
  }

  getLang(): string {
    return this.sdk?.environment?.i18n?.lang ?? 'ru';
  }

  isAuthorized(): boolean {
    try {
      return this.player?.isAuthorized() ?? false;
    } catch {
      return false;
    }
  }

  getPlayerName(): string {
    try {
      const name = this.player?.getPublicName?.();
      if (name) return name;
    } catch {
      // fall through to the neutral label
    }
    return 'Player';
  }

  getPlayerId(): string {
    try {
      return this.player?.getUniqueID() ?? '';
    } catch {
      return '';
    }
  }

  async login(): Promise<boolean> {
    if (!this.sdk?.auth) return false;
    try {
      await this.sdk.auth.openAuthDialog();
      this.player = await this.sdk.getPlayer();
      return this.isAuthorized();
    } catch (error) {
      console.warn('[sunset] login failed', error);
      return false;
    }
  }

  async loadCloudData(): Promise<Record<string, unknown> | null> {
    if (!this.player) return null;
    try {
      const data = await withTimeout(this.player.getData(['save']), 8_000, 'getData');
      const save = data['save'];
      return save && typeof save === 'object' ? (save as Record<string, unknown>) : null;
    } catch (error) {
      console.warn('[sunset] loadCloudData failed', error);
      return null;
    }
  }

  async saveCloudData(data: Record<string, unknown>, flush = false): Promise<void> {
    if (!this.player) return;
    try {
      await this.player.setData({ save: data }, flush);
    } catch (error) {
      console.warn('[sunset] saveCloudData failed', error);
    }
  }

  async submitStats(stats: Record<string, number>): Promise<void> {
    if (!this.player || !this.isAuthorized()) return;
    try {
      await this.player.setStats(stats);
    } catch (error) {
      console.warn('[sunset] submitStats failed', error);
    }
  }

  async getLeaderboard(name: string): Promise<LeaderboardSnapshot> {
    const boards = this.sdk?.leaderboards;
    if (!boards?.getEntries) return { entries: [], playerRank: null, available: false };

    try {
      const result = await withTimeout(
        boards.getEntries(name, { quantityTop: 10, quantityAround: 3, includeUser: true }),
        8_000,
        'getEntries',
      );
      const playerId = this.getPlayerId();
      const entries = (result.entries ?? []).map((entry) => ({
        rank: entry.rank,
        score: entry.score,
        name: entry.player?.publicName || 'Player',
        isPlayer: Boolean(playerId) && entry.player?.uniqueID === playerId,
      }));
      const own = entries.find((entry) => entry.isPlayer);
      return {
        entries,
        playerRank: result.userRank ?? own?.rank ?? null,
        available: true,
      };
    } catch (error) {
      console.warn('[sunset] getLeaderboard failed', error);
      return { entries: [], playerRank: null, available: false };
    }
  }

  async submitLeaderboardScore(name: string, score: number): Promise<boolean> {
    const boards = this.sdk?.leaderboards;
    if (!boards?.setScore || !this.isAuthorized()) return false;

    try {
      if (this.sdk?.isAvailableMethod) {
        const available = await this.sdk.isAvailableMethod('leaderboards.setScore');
        if (!available) return false;
      }
      await boards.setScore(name, Math.max(0, Math.round(score)));
      return true;
    } catch (error) {
      console.warn('[sunset] submitLeaderboardScore failed', error);
      return false;
    }
  }

  async showInterstitial(): Promise<boolean> {
    const adv = this.sdk?.adv;
    if (!adv?.showFullscreenAdv) return false;
    return this.runAd((callbacks) => adv.showFullscreenAdv({ callbacks }), false);
  }

  async showRewarded(): Promise<boolean> {
    const adv = this.sdk?.adv;
    if (!adv?.showRewardedVideo) return false;
    return this.runAd((callbacks) => adv.showRewardedVideo({ callbacks }), true);
  }

  isBannerVisible(): boolean {
    return this.bannerVisible;
  }

  getBannerHeight(): number {
    return this.bannerVisible ? BANNER_HEIGHT : 0;
  }

  async refreshBanner(): Promise<void> {
    try {
      const status = await this.sdk?.adv?.getBannerAdvStatus();
      this.bannerVisible = Boolean(status?.stickyAdvIsShowing);
    } catch {
      this.bannerVisible = false;
    }
  }

  async showBanner(): Promise<boolean> {
    try {
      await this.sdk?.adv?.showBannerAdv();
    } catch (error) {
      console.warn('[sunset] showBanner failed', error);
    }
    await this.refreshBanner();
    return this.bannerVisible;
  }

  async hideBanner(): Promise<void> {
    try {
      await this.sdk?.adv?.hideBannerAdv();
    } catch {
      // the banner may be controlled by the Console, not by the game
    }
    this.bannerVisible = false;
  }

  getStorage(): KVStorage {
    return this.storage;
  }

  private runAd(show: (callbacks: YandexAdvCallbacks) => void, needsReward: boolean): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      let settled = false;
      let rewarded = false;

      const finish = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };

      const timer = setTimeout(() => finish(false), ADS_TIMEOUT_MS);

      try {
        show({
          onRewarded: () => {
            rewarded = true;
          },
          onClose: (wasShown) => finish(needsReward ? rewarded : Boolean(wasShown)),
          onError: () => finish(false),
        });
      } catch (error) {
        console.warn('[sunset] ad failed', error);
        finish(false);
      }
    });
  }
}
