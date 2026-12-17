import { DEFAULT_UPGRADES, PICKUP, RUN, WORLD, type UpgradeLevels } from '../content/balance';
import type { RadioId } from '../content/radio';
import { Rng } from '../core/rng';
import { generateCity } from './citygen';
import { createDelivery } from './delivery';
import { specForUpgrades, nitroForUpgrades, throwForUpgrades } from './loadout';
import { createTraffic } from './traffic';
import type { SimState } from './types';
import { createVehicle } from './vehicle';

export function createWorld(
  seed: number = WORLD.defaultSeed,
  upgrades: UpgradeLevels = DEFAULT_UPGRADES,
  radio: RadioId = 1,
): SimState {
  const city = generateCity(seed);
  const spec = specForUpgrades(upgrades, radio);
  const rng = new Rng(seed ^ 0x9e3779b9);
  const player = createVehicle(city.spawn.x, city.spawn.y, city.spawn.angle, spec.hp);

  const state: SimState = {
    seed,
    time: 0,
    phase: 'running',
    city,
    player,
    upgrades,
    spec,
    throwSpec: throwForUpgrades(upgrades),
    nitroSpec: nitroForUpgrades(upgrades),
    radio,
    stats: {
      distance: 0,
      deliveries: 0,
      misses: 0,
      bestCombo: 0,
      styleDeliveries: 0,
      maxStars: 0,
    },
    timer: RUN.startTime,
    cash: 0,
    heat: 0,
    stars: 0,
    policeSpeedScale: 1,
    combo: 0,
    nitro: 1,
    nitroRegenWait: 0,
    nitroActive: false,
    bonusTimer: 0,
    bonusMultiplier: 0,
    delivery: createDelivery(city, player, rng),
    traffic: [],
    police: [],
    pickups: [],
    starChallenge: null,
    pickupTimer: PICKUP.initialDelay,
    rng,
    policeTimer: 0,
    bustTimer: 0,
    lastDeliveryAt: 0,
  };

  state.traffic = createTraffic(state);
  return state;
}
