import { describe, expect, it } from 'vitest';
import { FakePlatform } from '../test/fakePlatform';
import { Lifecycle } from './lifecycle';

describe('lifecycle', () => {
  it('sends GameplayAPI start/stop idempotently', () => {
    const platform = new FakePlatform();
    const lifecycle = new Lifecycle(platform);

    lifecycle.startGameplay();
    lifecycle.startGameplay();
    expect(platform.gameplayStarts).toBe(1);

    lifecycle.stopGameplay();
    lifecycle.stopGameplay();
    expect(platform.gameplayStops).toBe(1);
  });

  it('emits mute changes when the reason set changes', () => {
    const platform = new FakePlatform();
    const lifecycle = new Lifecycle(platform);
    const seen: boolean[] = [];
    lifecycle.events.on('mute', (muted) => seen.push(muted));

    lifecycle.muteFor('ad');
    lifecycle.muteFor('ad');
    lifecycle.muteFor('focus');
    expect(seen).toEqual([true]);

    lifecycle.unmuteFor('ad');
    expect(seen).toEqual([true]);
    lifecycle.unmuteFor('focus');
    expect(seen).toEqual([true, false]);
    expect(lifecycle.muted).toBe(false);
  });

  it('sends LoadingAPI.ready exactly once', () => {
    const platform = new FakePlatform();
    const lifecycle = new Lifecycle(platform);

    lifecycle.ready();
    lifecycle.ready();

    expect(platform.readyCalls).toBe(1);
  });
});
