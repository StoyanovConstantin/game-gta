import { describe, expect, it } from 'vitest';
import {
  DELIVERY,
  MINIMAP,
  NITRO,
  PLAYER_VEHICLE,
  UPGRADES,
  UPGRADE_KEYS,
  type UpgradeLevels,
} from '../content/balance';
import { RADIO } from '../content/radio';
import {
  nitroForUpgrades,
  playerDamageFactor,
  ramPushFactor,
  setRadio,
  specForUpgrades,
  throwForUpgrades,
} from './loadout';
import { createWorld } from './world';

function levels(partial: Partial<UpgradeLevels>): UpgradeLevels {
  return { engine: 0, tires: 0, armor: 0, throw: 0, nitro: 0, minimap: 0, ...partial };
}

/** Station 3 has no speed/grip buff, so it exposes the raw upgrade maths. */
const NEUTRAL = 3 as const;

describe('upgrades', () => {
  it('uses the same five-step price ladder for every branch', () => {
    for (const key of UPGRADE_KEYS) {
      expect(UPGRADES[key].prices).toEqual([150, 500, 1500, 2500, 5000]);
    }
  });

  it('stock levels match the base car (neutral station)', () => {
    const spec = specForUpgrades(levels({}), NEUTRAL);
    expect(spec.maxSpeed).toBeCloseTo(PLAYER_VEHICLE.maxSpeed, 6);
    expect(spec.hp).toBe(PLAYER_VEHICLE.hp);
    expect(spec.latGrip).toBe(PLAYER_VEHICLE.latGrip);
    expect(spec.maxSteer).toBeCloseTo(PLAYER_VEHICLE.maxSteer, 6);
  });

  it('engine raises speed and acceleration', () => {
    const spec = specForUpgrades(levels({ engine: 5 }), NEUTRAL);
    expect(spec.maxSpeed).toBeCloseTo(
      PLAYER_VEHICLE.maxSpeed * (1 + UPGRADES.engine.perLevel * 5),
      6,
    );
    expect(spec.accel).toBeGreaterThan(PLAYER_VEHICLE.accel);
  });

  it('armor adds HP and tires add grip', () => {
    const spec = specForUpgrades(levels({ armor: 3, tires: 2 }), NEUTRAL);
    expect(spec.hp).toBe(PLAYER_VEHICLE.hp + UPGRADES.armor.perLevel * 3);
    expect(spec.latGrip).toBeCloseTo(
      PLAYER_VEHICLE.latGrip * (1 + UPGRADES.tires.perLevel * 2),
      6,
    );
  });

  it('throw upgrades extend range', () => {
    const spec = throwForUpgrades(levels({ throw: 2 }));
    expect(spec.range).toBeCloseTo(DELIVERY.throwRange * (1 + UPGRADES.throw.perLevel * 2), 6);
  });

  it('nitro upgrades extend boost and refill from the same tank', () => {
    const base = nitroForUpgrades(levels({}));
    const max = nitroForUpgrades(levels({ nitro: 5 }));

    expect(base.drainPerSecond).toBeCloseTo(NITRO.drainPerSecond, 6);
    expect(base.regenPerSecond).toBeCloseTo(NITRO.regenPerSecond, 6);
    expect(max.drainPerSecond).toBeCloseTo(NITRO.drainPerSecond / 1.5, 6);
    expect(max.regenPerSecond).toBeCloseTo(NITRO.regenPerSecond * 1.5, 6);
    expect(max.drainPerSecond).toBeLessThan(base.drainPerSecond);
    expect(max.regenPerSecond).toBeGreaterThan(base.regenPerSecond);
  });

  it('minimap upgrades widen the map window', () => {
    const base = MINIMAP.viewMeters;
    const max = MINIMAP.viewMeters * (1 + MINIMAP.perLevel * 5);
    expect(max).toBeCloseTo(570, 6);
    expect(max).toBeGreaterThan(base);
  });
});

describe('radio buffs', () => {
  it('synthwave adds top speed and acceleration', () => {
    const base = specForUpgrades(levels({ engine: 2 }), NEUTRAL);
    const synth = specForUpgrades(levels({ engine: 2 }), 1);

    expect(synth.maxSpeed).toBeCloseTo(base.maxSpeed * RADIO[1].speed, 6);
    expect(synth.accel).toBeCloseTo(base.accel * RADIO[1].accel, 6);
    expect(synth.latGrip).toBeCloseTo(base.latGrip, 6);
  });

  it('latin pop adds grip and steering without changing speed', () => {
    const base = specForUpgrades(levels({ tires: 1 }), NEUTRAL);
    const latin = specForUpgrades(levels({ tires: 1 }), 2);

    expect(latin.maxSpeed).toBeCloseTo(base.maxSpeed, 6);
    expect(latin.latGrip).toBeCloseTo(base.latGrip * RADIO[2].grip, 6);
    expect(latin.maxSteer).toBeCloseTo(base.maxSteer * RADIO[2].steer, 6);
    expect(latin.maxSteerFast).toBeCloseTo(base.maxSteerFast * RADIO[2].steer, 6);
  });

  it('rock softens damage and enables ram pushes', () => {
    expect(playerDamageFactor(createWorld(7, levels({}), 1))).toBe(1);
    const rock = createWorld(7, levels({}), 3);
    expect(playerDamageFactor(rock)).toBeCloseTo(0.6, 6);
    expect(ramPushFactor(rock)).toBeGreaterThan(0);

    const neutral = createWorld(7, levels({}), 1);
    expect(ramPushFactor(neutral)).toBe(0);
  });

  it('setRadio re-applies the buff and keeps current HP', () => {
    const sim = createWorld(7, levels({}), NEUTRAL);
    sim.player.hp = 64;

    expect(setRadio(sim, 1)).toBe(true);
    expect(sim.radio).toBe(1);
    expect(sim.spec.maxSpeed).toBeCloseTo(PLAYER_VEHICLE.maxSpeed * RADIO[1].speed, 6);
    expect(sim.player.hp).toBe(64);
    expect(setRadio(sim, 1)).toBe(false);
  });
});
