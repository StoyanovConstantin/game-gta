import type { IPlatform } from '../platform/types';

/** The slice of Lifecycle the ad flow needs (keeps tests trivial). */
export interface AdLifecycle {
  muteFor(reason: string): void;
  unmuteFor(reason: string): void;
  stopGameplay(): void;
}

export interface AdsOptions {
  /** Minimum time between two interstitials. Platform limits are stricter. */
  interstitialCooldownMs?: number;
  now?: () => number;
}

const DEFAULT_COOLDOWN_MS = 120_000;

/**
 * Ad orchestration on top of the platform layer.
 *
 * Rules baked in here (docs/yandex-sdk.md §6.9):
 * - sound and GameplayAPI are off for the whole ad, not only after `onOpen`;
 * - interstitial never fires by itself, only from a player action;
 * - one ad at a time, so double clicks cannot stack shows;
 * - rewarded resolves exactly once per call, the caller grants the reward.
 */
export class AdsService {
  private readonly cooldownMs: number;
  private readonly now: () => number;

  private lastInterstitialAt = Number.NEGATIVE_INFINITY;
  private busy = false;

  constructor(
    private readonly platform: IPlatform,
    private readonly lifecycle: AdLifecycle,
    options: AdsOptions = {},
  ) {
    this.cooldownMs = options.interstitialCooldownMs ?? DEFAULT_COOLDOWN_MS;
    this.now = options.now ?? (() => Date.now());
  }

  get isBusy(): boolean {
    return this.busy;
  }

  get canShowInterstitial(): boolean {
    return !this.busy && this.now() - this.lastInterstitialAt >= this.cooldownMs;
  }

  /** Marks the cooldown even when the platform refuses to show an ad. */
  async showInterstitial(): Promise<boolean> {
    if (!this.canShowInterstitial) return false;

    this.busy = true;
    this.lastInterstitialAt = this.now();
    this.lifecycle.muteFor('ad');
    this.lifecycle.stopGameplay();
    try {
      return await this.platform.showInterstitial();
    } catch (error) {
      console.warn('[sunset] interstitial failed', error);
      return false;
    } finally {
      this.lifecycle.unmuteFor('ad');
      this.busy = false;
    }
  }

  async showRewarded(): Promise<boolean> {
    if (this.busy) return false;

    this.busy = true;
    this.lifecycle.muteFor('ad');
    this.lifecycle.stopGameplay();
    try {
      return await this.platform.showRewarded();
    } catch (error) {
      console.warn('[sunset] rewarded failed', error);
      return false;
    } finally {
      this.lifecycle.unmuteFor('ad');
      this.busy = false;
    }
  }
}
