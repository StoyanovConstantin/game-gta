import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakePlatform } from '../test/fakePlatform';
import {
  DEFAULT_SAVE,
  LOCAL_SAVE_KEY,
  SaveService,
  mergeSaves,
  migrateSave,
} from './save';

describe('save migration', () => {
  it('returns a valid default for garbage', () => {
    expect(migrateSave(null)).toEqual(DEFAULT_SAVE);
    expect(migrateSave('nope')).toEqual(DEFAULT_SAVE);
    expect(migrateSave(42)).toEqual(DEFAULT_SAVE);
  });

  it('clamps upgrades and cash', () => {
    const save = migrateSave({
      cash: -100,
      upgrades: { engine: 99, tires: -4, armor: 2.6, throw: 'x' },
      best: { cash: -5, deliveries: 3.4, combo: 1e9 },
      radio: 7,
      runs: -2,
    });

    expect(save.cash).toBe(0);
    expect(save.upgrades).toEqual({
      engine: 5,
      tires: 0,
      armor: 3,
      throw: 0,
      nitro: 0,
      minimap: 0,
    });
    expect(save.best.cash).toBe(0);
    expect(save.best.deliveries).toBe(3);
    expect(save.best.combo).toBe(1e9);
    expect(save.radio).toBe(1);
    expect(save.skin).toBe('classic');
    expect(save.ownedSkins).toEqual(['classic']);
    expect(save.runs).toBe(0);
  });

  it('keeps a valid save intact', () => {
    const source = {
      cash: 1250,
      upgrades: { engine: 2, tires: 1, armor: 3, throw: 4, nitro: 2, minimap: 5 },
      best: { cash: 980, deliveries: 12, combo: 7 },
      radio: 3,
      skin: 'neon',
      ownedSkins: ['classic', 'neon'],
      tutorialDone: true,
      runs: 42,
    };

    const save = migrateSave(source);
    expect(save.cash).toBe(1250);
    expect(save.upgrades).toEqual(source.upgrades);
    expect(save.best).toEqual(source.best);
    expect(save.radio).toBe(3);
    expect(save.skin).toBe('neon');
    expect(save.ownedSkins).toEqual(['classic', 'neon']);
    expect(save.tutorialDone).toBe(true);
    expect(save.runs).toBe(42);
  });
});

describe('save merge', () => {
  it('takes cash from the newer save and maxes permanent progress', () => {
    const local = migrateSave({
      cash: 500,
      upgrades: { engine: 2, tires: 0, armor: 0, throw: 0 },
      best: { cash: 200, deliveries: 3, combo: 2 },
      runs: 4,
      tutorialDone: false,
    });
    const cloud = migrateSave({
      cash: 100,
      upgrades: { engine: 0, tires: 3, armor: 1, throw: 0 },
      best: { cash: 900, deliveries: 5, combo: 4 },
      runs: 9,
      tutorialDone: true,
    });

    const merged = mergeSaves(local, cloud);

    expect(merged.cash).toBe(100);
    expect(merged.upgrades).toEqual({
      engine: 2,
      tires: 3,
      armor: 1,
      throw: 0,
      nitro: 0,
      minimap: 0,
    });
    expect(merged.best).toEqual({ cash: 900, deliveries: 5, combo: 4 });
    expect(merged.runs).toBe(9);
    expect(merged.tutorialDone).toBe(true);
  });

  it('unions purchased skins and keeps the newer equipped one', () => {
    const local = migrateSave({
      runs: 2,
      skin: 'neon',
      ownedSkins: ['classic', 'neon'],
    });
    const cloud = migrateSave({
      runs: 5,
      skin: 'sunset',
      ownedSkins: ['classic', 'sunset'],
    });

    const merged = mergeSaves(local, cloud);
    expect(merged.ownedSkins).toEqual(['classic', 'sunset', 'neon']);
    expect(merged.skin).toBe('sunset');
  });

  it('falls back to the default skin when the equipped one is not owned', () => {
    const save = migrateSave({ skin: 'midnight', ownedSkins: ['classic'] });
    expect(save.skin).toBe('classic');
    expect(migrateSave({ skin: 'unknown', ownedSkins: ['nope'] }).ownedSkins).toEqual(['classic']);
  });

  it('prefers higher cash when both saves have the same run count', () => {
    const local = migrateSave({ cash: 100, runs: 2 });
    const cloud = migrateSave({ cash: 300, runs: 2 });
    expect(mergeSaves(local, cloud).cash).toBe(300);
  });
});

describe('save service', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('prefers the more played copy and mirrors it locally', async () => {
    const platform = new FakePlatform('yandex');
    platform.storage.setItem(
      LOCAL_SAVE_KEY,
      JSON.stringify({ cash: 100, runs: 1, upgrades: { engine: 1 } }),
    );
    platform.cloudData = {
      cash: 300,
      runs: 3,
      upgrades: { engine: 0, tires: 1, armor: 0, throw: 0 },
      best: { cash: 450, deliveries: 4, combo: 2 },
    };

    const save = new SaveService(platform);
    await save.load();

    expect(save.value.cash).toBe(300);
    expect(save.value.runs).toBe(3);
    expect(save.value.upgrades.engine).toBe(1);
    expect(save.value.upgrades.tires).toBe(1);
    expect(save.value.best.cash).toBe(450);

    const mirror = JSON.parse(platform.storage.getItem(LOCAL_SAVE_KEY) ?? '{}') as {
      cash: number;
    };
    expect(mirror.cash).toBe(300);
  });

  it('merges cloud progress after login and flushes with flush=true', async () => {
    const platform = new FakePlatform('yandex');
    const save = new SaveService(platform);
    await save.load();

    expect(save.isAuthorized).toBe(false);
    expect(save.playerName).toBe('Guest');

    platform.cloudData = {
      cash: 900,
      runs: 10,
      upgrades: { engine: 3, tires: 0, armor: 0, throw: 0 },
      best: { cash: 700, deliveries: 9, combo: 5 },
    };

    expect(await save.login()).toBe(true);
    expect(save.isAuthorized).toBe(true);
    expect(save.playerName).toBe('Tester');
    expect(save.value.cash).toBe(900);
    expect(save.value.upgrades.engine).toBe(3);
    expect(save.value.best.cash).toBe(700);

    const lastWrite = platform.cloudWrites[platform.cloudWrites.length - 1];
    expect(lastWrite?.flush).toBe(true);
  });

  it('resets progress and writes the default save', async () => {
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    });

    const platform = new FakePlatform();
    const save = new SaveService(platform);
    await save.load();

    save.update({ cash: 500 });
    await save.reset();

    expect(save.value).toEqual(DEFAULT_SAVE);
    const lastWrite = platform.cloudWrites[platform.cloudWrites.length - 1];
    expect(lastWrite?.flush).toBe(true);
    expect(lastWrite?.data['cash']).toBe(0);
  });
});
