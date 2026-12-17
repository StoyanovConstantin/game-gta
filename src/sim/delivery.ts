import { DELIVERY } from '../content/balance';
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import type { City, CityTarget } from './city';
import type { DeliveryState, PackageState, SimState, ThrowSpec, VehicleState } from './types';
import { vehicleSpeed } from './vehicle';

export interface PackageHit {
  x: number;
  y: number;
  z: number;
  target: number;
  /** Player speed when the package was thrown. */
  speed: number;
}

export interface DeliveryUpdate {
  hits: PackageHit[];
  misses: PackageHit[];
  thrown: number;
  /** Throw pressed with no valid target: no cooldown is spent. */
  blocked: boolean;
}

export interface AimResult {
  target: number;
  distance: number;
  aimed: boolean;
}

let nextPackageId = 1;

/** Chooses a reachable balcony, favouring targets in front of the player. */
export function pickTarget(
  city: City,
  player: VehicleState,
  rng: Rng,
  minDistance: number = DELIVERY.nextMinDistance,
  maxDistance: number = DELIVERY.nextMaxDistance,
): number {
  if (city.targets.length === 0) return -1;

  const speed = Math.hypot(player.vx, player.vy);
  const heading = speed > 2 ? Math.atan2(player.vy, player.vx) : player.angle;
  const headingX = Math.cos(heading);
  const headingY = Math.sin(heading);

  let best = -1;
  let bestScore = Number.POSITIVE_INFINITY;
  let nearest = -1;
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (let i = 0; i < city.targets.length; i++) {
    const target = city.targets[i]!;
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const distance = Math.hypot(dx, dy);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = i;
    }
    if (distance < minDistance || distance > maxDistance) continue;

    const dot = (dx * headingX + dy * headingY) / Math.max(1, distance);
    const score = distance * (1.35 - 0.55 * Math.max(0, dot)) + rng.float(0, 45);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }

  if (best >= 0) return best;
  return nearest >= 0 ? nearest : 0;
}

export function createDelivery(city: City, player: VehicleState, rng: Rng): DeliveryState {
  return {
    target: pickTarget(city, player, rng, DELIVERY.firstMinDistance, DELIVERY.firstMaxDistance),
    aimed: false,
    aimDistance: 0,
    cooldown: 0,
    nextTimer: 0,
    packages: [],
    sinceDelivery: 0,
  };
}

export function targetOf(city: City, state: DeliveryState): CityTarget | null {
  if (state.target < 0) return null;
  return city.targets[state.target] ?? null;
}

/**
 * The next balcony spawns farther away after every delivered package, so a
 * long chain keeps sending the courier across the map instead of next door.
 */
export function nextTargetRange(deliveries: number): { min: number; max: number } {
  const minGrowth = Math.min(DELIVERY.nextGrowthCap, deliveries * DELIVERY.nextMinGrowth);
  const maxGrowth = Math.min(DELIVERY.nextGrowthCap, deliveries * DELIVERY.nextMaxGrowth);
  return {
    min: DELIVERY.nextMinDistance + minGrowth,
    max: DELIVERY.nextMaxDistance + maxGrowth,
  };
}

/** Every delivery in the run shortens the comfortable throw distance. */
export function throwRangeFor(state: SimState): number {
  const decayed = state.throwSpec.range - state.stats.deliveries * DELIVERY.rangeDecayPerDelivery;
  return Math.max(DELIVERY.rangeMin, decayed);
}

/**
 * Aim assist: a throw is allowed whenever the active balcony is in range.
 * The car's heading no longer restricts the throw (M4 playtest feedback).
 */
export function evaluateAim(
  city: City,
  player: VehicleState,
  delivery: DeliveryState,
  spec: ThrowSpec,
): AimResult {
  const target = targetOf(city, delivery);
  if (!target) return { target: -1, distance: 0, aimed: false };

  const dx = target.x - player.x;
  const dy = target.y - player.y;
  const distance = Math.hypot(dx, dy);

  return { target: delivery.target, distance, aimed: distance <= spec.range };
}

export interface ThrowSolution {
  startX: number;
  startY: number;
  startZ: number;
  flight: number;
  vx: number;
  vy: number;
  vz: number;
}

/** Ballistic solution used by both the real package and the HUD preview arc. */
export function solveThrow(
  player: VehicleState,
  target: CityTarget,
): ThrowSolution {
  // The package leaves the car towards the balcony, so throws behind the car
  // also look right now that the heading no longer gates the throw.
  const toTargetX = target.x - player.x;
  const toTargetY = target.y - player.y;
  const toTarget = Math.max(1e-4, Math.hypot(toTargetX, toTargetY));

  const startX = player.x + (toTargetX / toTarget) * 1.6;
  const startY = player.y + (toTargetY / toTarget) * 1.6;
  const dx = target.x - startX;
  const dy = target.y - startY;
  const distance = Math.max(1, Math.hypot(dx, dy));

  const flight = clamp(distance / DELIVERY.arcSpeed, 0.35, 1.2);
  const vx = dx / flight;
  const vy = dy / flight;
  const vz =
    (target.z - DELIVERY.startHeight + 0.5 * DELIVERY.gravity * flight * flight) / flight;

  return { startX, startY, startZ: DELIVERY.startHeight, flight, vx, vy, vz };
}

function spawnPackage(state: SimState, target: CityTarget, update: DeliveryUpdate): void {
  const player = state.player;
  const cos = Math.cos(player.angle);
  const sin = Math.sin(player.angle);
  const solution = solveThrow(player, target);

  // A little scatter from the car's lateral slip keeps throws alive.
  const lateral = -player.vx * sin + player.vy * cos;
  const distance = Math.max(1, Math.hypot(target.x - solution.startX, target.y - solution.startY));
  const nx = -(target.y - solution.startY) / distance;
  const ny = (target.x - solution.startX) / distance;
  const spread = state.rng.float(-0.25, 0.25) + lateral * 0.02;

  const pkg: PackageState = {
    id: nextPackageId++,
    x: solution.startX,
    y: solution.startY,
    z: solution.startZ,
    vx: solution.vx + nx * spread,
    vy: solution.vy + ny * spread,
    vz: solution.vz,
    life: solution.flight + 0.6,
    target: state.delivery.target,
    throwSpeed: vehicleSpeed(player),
  };

  state.delivery.packages.push(pkg);
  if (state.delivery.packages.length > DELIVERY.maxPackages) {
    state.delivery.packages.shift();
  }

  update.thrown++;
}

/** Advances aim, cooldowns, target rotation and package physics. */
export function updateDelivery(
  state: SimState,
  throwPressed: boolean,
  dt: number,
): DeliveryUpdate {
  const update: DeliveryUpdate = { hits: [], misses: [], thrown: 0, blocked: false };
  const delivery = state.delivery;
  const city = state.city;

  delivery.cooldown = Math.max(0, delivery.cooldown - dt);
  delivery.nextTimer = Math.max(0, delivery.nextTimer - dt);
  delivery.sinceDelivery += dt;

  if (delivery.target < 0 && delivery.nextTimer <= 0) {
    const range = nextTargetRange(state.stats.deliveries);
    delivery.target = pickTarget(city, state.player, state.rng, range.min, range.max);
  }

  const aim = evaluateAim(city, state.player, delivery, { range: throwRangeFor(state) });
  delivery.aimed = aim.aimed;
  delivery.aimDistance = aim.distance;

  if (throwPressed && delivery.cooldown <= 0) {
    const target = targetOf(city, delivery);
    if (target && aim.aimed) {
      spawnPackage(state, target, update);
      delivery.cooldown = DELIVERY.cooldown;
    } else {
      update.blocked = true;
    }
  }

  for (let i = delivery.packages.length - 1; i >= 0; i--) {
    const pkg = delivery.packages[i]!;
    pkg.life -= dt;
    pkg.x += pkg.vx * dt;
    pkg.y += pkg.vy * dt;
    pkg.z += pkg.vz * dt;
    pkg.vz -= DELIVERY.gravity * dt;

    const target = city.targets[pkg.target];
    const hit =
      target !== undefined &&
      Math.hypot(pkg.x - target.x, pkg.y - target.y) <= DELIVERY.hitRadius &&
      Math.abs(pkg.z - target.z) <= DELIVERY.hitHeight;

    if (hit) {
      update.hits.push({
        x: pkg.x,
        y: pkg.y,
        z: pkg.z,
        target: pkg.target,
        speed: pkg.throwSpeed,
      });
      delivery.packages.splice(i, 1);
      delivery.target = -1;
      delivery.nextTimer = DELIVERY.nextDelay;
      continue;
    }

    if (pkg.z <= 0 || pkg.life <= 0) {
      update.misses.push({
        x: pkg.x,
        y: pkg.y,
        z: 0,
        target: pkg.target,
        speed: pkg.throwSpeed,
      });
      delivery.packages.splice(i, 1);
      delivery.cooldown = Math.max(delivery.cooldown, DELIVERY.missCooldown);
    }
  }

  return update;
}
