import { describe, expect, it, vi } from 'vitest';
import { AdsService } from './ads';
import { FakePlatform } from '../test/fakePlatform';

function lifecycle() {
  const muteFor = vi.fn<(reason: string) => void>();
  const unmuteFor = vi.fn<(reason: string) => void>();
  const stopGameplay = vi.fn<() => void>();
  return { life: { muteFor, unmuteFor, stopGameplay }, muteFor, unmuteFor, stopGameplay };
}

describe('ads service', () => {
  it('mutes, stops gameplay and unmutes around an interstitial', async () => {
    const platform = new FakePlatform();
    const { life, muteFor, unmuteFor, stopGameplay } = lifecycle();
    const ads = new AdsService(platform, life, { interstitialCooldownMs: 1000 });

    expect(await ads.showInterstitial()).toBe(true);

    expect(muteFor).toHaveBeenCalledWith('ad');
    expect(unmuteFor).toHaveBeenCalledWith('ad');
    expect(stopGameplay).toHaveBeenCalledTimes(1);
    expect(platform.interstitialCalls).toBe(1);
  });

  it('enforces the interstitial cooldown, including failed shows', async () => {
    const platform = new FakePlatform();
    const { life } = lifecycle();
    let now = 10_000;
    const ads = new AdsService(platform, life, {
      interstitialCooldownMs: 1000,
      now: () => now,
    });

    platform.adsResult = false;
    expect(await ads.showInterstitial()).toBe(false);
    expect(ads.canShowInterstitial).toBe(false);
    expect(await ads.showInterstitial()).toBe(false);
    expect(platform.interstitialCalls).toBe(1);

    now += 1000;
    expect(ads.canShowInterstitial).toBe(true);
    platform.adsResult = true;
    expect(await ads.showInterstitial()).toBe(true);
  });

  it('unmutes after a rewarded failure', async () => {
    const platform = new FakePlatform();
    platform.adsResult = false;
    const { life, muteFor, unmuteFor, stopGameplay } = lifecycle();
    const ads = new AdsService(platform, life);

    expect(await ads.showRewarded()).toBe(false);
    expect(muteFor).toHaveBeenCalledWith('ad');
    expect(unmuteFor).toHaveBeenCalledWith('ad');
    expect(stopGameplay).toHaveBeenCalledTimes(1);
  });

  it('allows only one ad at a time', async () => {
    const platform = new FakePlatform();
    const { life } = lifecycle();
    const ads = new AdsService(platform, life);

    let finish: (value: boolean) => void = () => undefined;
    const pending = new Promise<boolean>((resolve) => {
      finish = resolve;
    });
    const spy = vi.spyOn(platform, 'showRewarded').mockReturnValue(pending);

    const first = ads.showRewarded();
    expect(await ads.showRewarded()).toBe(false);
    expect(spy).toHaveBeenCalledTimes(1);

    finish(true);
    expect(await first).toBe(true);
    expect(ads.isBusy).toBe(false);
  });

  it('survives a platform exception and restores sound', async () => {
    const platform = new FakePlatform();
    const { life, unmuteFor } = lifecycle();
    const ads = new AdsService(platform, life);
    vi.spyOn(platform, 'showRewarded').mockRejectedValue(new Error('boom'));

    expect(await ads.showRewarded()).toBe(false);
    expect(ads.isBusy).toBe(false);
    expect(unmuteFor).toHaveBeenCalledWith('ad');
  });
});
