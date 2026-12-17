import {
  DELIVERY,
  NITRO,
  PLAYER_VEHICLE,
  UPGRADES,
  type UpgradeLevels,
  type VehicleSpec,
} from '../content/balance';
import { RADIO, type RadioId } from '../content/radio';
import type { NitroSpec, SimState, ThrowSpec } from './types';

/**
 * Applies permanent upgrade levels to the base vehicle stats, then the active
 * radio buff on top (GDD §6: exactly one station, always active).
 */
export function specForUpgrades(levels: UpgradeLevels, radio: RadioId = 1): VehicleSpec {
  const engine = 1 + UPGRADES.engine.perLevel * levels.engine;
  const tires = 1 + UPGRADES.tires.perLevel * levels.tires;
  const buff = RADIO[radio];

  return {
    ...PLAYER_VEHICLE,
    maxSpeed: PLAYER_VEHICLE.maxSpeed * engine * buff.speed,
    accel: PLAYER_VEHICLE.accel * engine * buff.accel,
    latGrip: PLAYER_VEHICLE.latGrip * tires * buff.grip,
    maxSteer: PLAYER_VEHICLE.maxSteer * buff.steer,
    maxSteerFast: PLAYER_VEHICLE.maxSteerFast * buff.steer,
    hp: PLAYER_VEHICLE.hp + UPGRADES.armor.perLevel * levels.armor,
  };
}

export function throwForUpgrades(levels: UpgradeLevels): ThrowSpec {
  return {
    range: DELIVERY.throwRange * (1 + UPGRADES.throw.perLevel * levels.throw),
  };
}

/**
 * Nitro upgrades keep the 0..1 tank but make it last longer and refill faster:
 * drain is divided by the bonus and regen multiplied by it.
 */
export function nitroForUpgrades(levels: UpgradeLevels): NitroSpec {
  const bonus = 1 + UPGRADES.nitro.perLevel * levels.nitro;
  return {
    drainPerSecond: NITRO.drainPerSecond / bonus,
    regenPerSecond: NITRO.regenPerSecond * bonus,
  };
}

/** Damage the player takes from an impact; rock radio softens it. */
export function playerDamageFactor(state: SimState): number {
  return RADIO[state.radio].damageTaken;
}

/** Extra impulse the player pushes into another car when ramming. */
export function ramPushFactor(state: SimState): number {
  return RADIO[state.radio].ramPush;
}

/**
 * Switches stations mid-run. Speed/grip change immediately; current HP is kept
 * (only clamped if a future radio rule ever lowers max HP).
 */
export function setRadio(state: SimState, radio: RadioId): boolean {
  if (state.radio === radio) return false;

  state.radio = radio;
  state.spec = specForUpgrades(state.upgrades, radio);
  state.player.hp = Math.max(0, Math.min(state.player.hp, state.spec.hp));
  return true;
}
