import {
  CAR_BODY,
  COLLISION,
  DELIVERY,
  NITRO,
  POLICE,
  RUN,
  SCORING,
  SURFACE,
  TRAFFIC,
  WANTED,
} from '../content/balance';
import { collideDynamic, collideWithWorld, type DynamicBody, type Impact } from './collision';
import { updateDelivery, type PackageHit } from './delivery';
import { playerDamageFactor, ramPushFactor } from './loadout';
import { policeDamageFor, updateBusted, updatePolice } from './police';
import { updatePickups, type PickupCollected, type StarResult } from './pickups';
import { updateDestructibleProps, type PropBreakEvent } from './props';
import { isOnRoad } from './surface';
import { deliveryReward } from './scoring';
import { updateTraffic } from './traffic';
import type { PoliceCar, RunPhase, SimInput, SimState, TrafficCar } from './types';
import { updateVehicle, vehicleSpeed } from './vehicle';
import { coolDownHeat, starsForHeat } from './wanted';

export interface DeliveryHitEvent {
  x: number;
  y: number;
  z: number;
  cash: number;
  /** Base courier pay before combo/style. */
  earned: number;
  /** Combo/style part of the payout. */
  bonus: number;
  /** Extra for delivering inside the 10 s order window. */
  orderBonus: number;
  /** Order multiplier applied to this delivery (0 on the first one). */
  multiplier: number;
  combo: number;
  style: boolean;
  /** HP restored by this delivery (combo-scaled). */
  heal: number;
}

export interface StepEvents {
  impacts: Impact[];
  skidding: boolean;
  wrecked: boolean;
  hits: DeliveryHitEvent[];
  misses: PackageHit[];
  thrown: number;
  throwBlocked: boolean;
  propsBroken: PropBreakEvent[];
  /** True when the player touched any traffic or police car this step. */
  carHit: boolean;
  /** True when at least one balcony was reached this step. */
  delivered: boolean;
  pickups: PickupCollected[];
  starResult: StarResult;
  starsChanged: boolean;
  /** +1 on promotion, −1 on heat decay/star pickup. */
  starsDelta: number;
  runEnded: RunPhase | null;
}

export function createStepEvents(): StepEvents {
  return {
    impacts: [],
    skidding: false,
    wrecked: false,
    hits: [],
    misses: [],
    thrown: 0,
    throwBlocked: false,
    propsBroken: [],
    carHit: false,
    delivered: false,
    pickups: [],
    starResult: null,
    starsChanged: false,
    starsDelta: 0,
    runEnded: null,
  };
}

/** Call once per rendered frame, before running the fixed steps. */
export function resetStepEvents(events: StepEvents): void {
  events.impacts.length = 0;
  events.skidding = false;
  events.wrecked = false;
  events.hits.length = 0;
  events.misses.length = 0;
  events.thrown = 0;
  events.throwBlocked = false;
  events.propsBroken.length = 0;
  events.carHit = false;
  events.delivered = false;
  events.pickups.length = 0;
  events.starResult = null;
  events.starsChanged = false;
  events.starsDelta = 0;
  events.runEnded = null;
}

function damageFromImpact(speed: number): number {
  if (speed <= COLLISION.minImpactSpeed) return 0;
  return (speed - COLLISION.minImpactSpeed) * COLLISION.damagePerSpeed;
}

function playerBody(state: SimState): DynamicBody {
  const player = state.player;
  return {
    x: player.x,
    y: player.y,
    angle: player.angle,
    vx: player.vx,
    vy: player.vy,
    halfLength: CAR_BODY.halfLength,
    halfWidth: CAR_BODY.halfWidth,
    mass: state.spec.mass,
  };
}

function syncPlayer(state: SimState, body: DynamicBody): void {
  const player = state.player;
  player.x = body.x;
  player.y = body.y;
  player.vx = body.vx;
  player.vy = body.vy;
}

function carBody(car: TrafficCar): DynamicBody {
  return {
    x: car.x,
    y: car.y,
    angle: car.angle,
    vx: car.vx,
    vy: car.vy,
    halfLength: car.halfLength,
    halfWidth: car.halfWidth,
    mass: car.mass,
  };
}

function syncCar(car: TrafficCar, body: DynamicBody): void {
  car.x = body.x;
  car.y = body.y;
  car.vx = body.vx;
  car.vy = body.vy;
}

function policeBody(cop: PoliceCar): DynamicBody {
  return {
    x: cop.x,
    y: cop.y,
    angle: cop.angle,
    vx: cop.vx,
    vy: cop.vy,
    halfLength: cop.halfLength,
    halfWidth: cop.halfWidth,
    mass: cop.mass,
  };
}

function syncPolice(cop: PoliceCar, body: DynamicBody): void {
  cop.x = body.x;
  cop.y = body.y;
  cop.vx = body.vx;
  cop.vy = body.vy;
}

function nearestPoliceDistance(state: SimState): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const cop of state.police) {
    nearest = Math.min(nearest, Math.hypot(cop.x - state.player.x, cop.y - state.player.y));
  }
  return nearest;
}

function resolveTrafficCollisions(state: SimState, events: StepEvents): void {
  const player = state.player;
  const damageFactor = playerDamageFactor(state);
  const ramPush = ramPushFactor(state);

  for (const car of state.traffic) {
    if (Math.abs(car.x - player.x) > 14 || Math.abs(car.y - player.y) > 14) continue;

    const a = playerBody(state);
    const b = carBody(car);
    const impact = collideDynamic(a, b, COLLISION.carRestitution, COLLISION.carFriction);
    if (!impact) continue;

    syncPlayer(state, a);
    syncCar(car, b);
    car.speed = Math.max(0, car.speed - impact.speed * 0.5);

    if (ramPush > 0) {
      car.vx -= impact.nx * impact.speed * ramPush;
      car.vy -= impact.ny * impact.speed * ramPush;
    }

    events.impacts.push(impact);
    events.carHit = true;
    player.hp = Math.max(
      0,
      player.hp - damageFromImpact(impact.speed) * TRAFFIC.damageScale * damageFactor,
    );
  }
}

function resolvePoliceCollisions(state: SimState, events: StepEvents): void {
  const player = state.player;
  const damageFactor = playerDamageFactor(state);
  const ramPush = ramPushFactor(state);

  for (const cop of state.police) {
    if (Math.abs(cop.x - player.x) > 14 || Math.abs(cop.y - player.y) > 14) continue;

    const a = playerBody(state);
    const b = policeBody(cop);
    const impact = collideDynamic(a, b, COLLISION.carRestitution, COLLISION.carFriction);
    if (!impact) continue;

    syncPlayer(state, a);
    syncPolice(cop, b);
    cop.speed *= 0.7;

    if (ramPush > 0) {
      cop.vx -= impact.nx * impact.speed * ramPush;
      cop.vy -= impact.ny * impact.speed * ramPush;
    }

    events.impacts.push(impact);
    events.carHit = true;

    // Frontal player-to-cop hits no longer shred HP: the cruiser is stunned
    // and the wanted level rises instead.
    const dx = cop.x - player.x;
    const dy = cop.y - player.y;
    const distance = Math.hypot(dx, dy);
    const facing =
      distance > 0.01
        ? (Math.cos(player.angle) * dx + Math.sin(player.angle) * dy) / distance
        : 1;
    const headOn = facing > 0.55 && impact.speed > 4;

    if (cop.spawnGrace <= 0 && cop.stun <= 0) {
      if (headOn) {
        cop.stun = POLICE.headOnStun;
        state.heat = Math.min(WANTED.maxHeat, state.heat + POLICE.headOnHeat);
      }
      player.hp = Math.max(
        0,
        player.hp -
          damageFromImpact(impact.speed) *
            POLICE.damageMultiplier *
            policeDamageFor(cop.kind) *
            damageFactor,
      );
    }
  }
}

/**
 * One fixed simulation step: driving, city collisions, traffic, police,
 * deliveries, scoring, heat and run-end conditions.
 */
export function stepSim(state: SimState, input: SimInput, dt: number, events: StepEvents): void {
  if (state.phase !== 'running') return;

  state.time += dt;
  state.timer = Math.max(0, state.timer - dt);

  const bonusWasActive = state.bonusTimer > 0;
  state.bonusTimer = Math.max(0, state.bonusTimer - dt);
  if (bonusWasActive && state.bonusTimer === 0) state.bonusMultiplier = 0;

  const player = state.player;

  const wantsNitro =
    input.nitro &&
    input.throttle > 0.1 &&
    !input.handbrake &&
    state.nitro > NITRO.minActivate;
  state.nitroActive = wantsNitro;
  if (wantsNitro) {
    state.nitro = Math.max(0, state.nitro - state.nitroSpec.drainPerSecond * dt);
    state.nitroRegenWait = NITRO.regenDelay;
  } else {
    state.nitroRegenWait = Math.max(0, state.nitroRegenWait - dt);
    if (state.nitroRegenWait <= 0) {
      state.nitro = Math.min(
        NITRO.capacity,
        state.nitro + state.nitroSpec.regenPerSecond * dt,
      );
    }
  }

  const onRoad = isOnRoad(state.city, player.x, player.y);
  const roadSpeed = onRoad ? 1 : SURFACE.offRoadSpeed;
  const roadAccel = onRoad ? 1 : SURFACE.offRoadAccel;
  const speedScale = roadSpeed * (state.nitroActive ? NITRO.speedMultiplier : 1);
  const accelScale = roadAccel * (state.nitroActive ? NITRO.accelMultiplier : 1);
  updateVehicle(player, input, dt, state.spec, speedScale, accelScale);

  const wallImpact = collideWithWorld(
    player,
    CAR_BODY.halfLength,
    CAR_BODY.halfWidth,
    state.city.colliders,
    COLLISION.restitution,
    COLLISION.friction,
    COLLISION.iterations,
  );

  if (wallImpact) {
    events.impacts.push(wallImpact);
    player.hp = Math.max(
      0,
      player.hp - damageFromImpact(wallImpact.speed) * playerDamageFactor(state),
    );
  }

  updateTraffic(state, dt);
  updatePolice(state, dt);
  resolveTrafficCollisions(state, events);
  resolvePoliceCollisions(state, events);

  // Dynamic bodies may have pushed the player into a wall; keep them out.
  collideWithWorld(
    player,
    CAR_BODY.halfLength,
    CAR_BODY.halfWidth,
    state.city.colliders,
    COLLISION.restitution,
    COLLISION.friction,
    COLLISION.iterations,
  );

  updateDestructibleProps(state, events.propsBroken);

  const deliveryUpdate = updateDelivery(state, input.throwPackage, dt);
  events.thrown += deliveryUpdate.thrown;
  if (deliveryUpdate.blocked) events.throwBlocked = true;

  const speed = vehicleSpeed(player);

  for (const hit of deliveryUpdate.hits) {
    state.combo += 1;
    const reward = deliveryReward(hit.speed);
    const windowActive = state.bonusTimer > 0;
    // The second chained delivery already pays ×0.25. The multiplier applies
    // to the base order pay only; Style Bonus is a separate reward.
    const appliedMultiplier = windowActive
      ? Math.min(SCORING.orderBonusMax, state.bonusMultiplier + SCORING.orderBonusStep)
      : SCORING.orderBonusStart;
    const orderBonus = Math.round(reward.base * appliedMultiplier);
    state.bonusMultiplier = appliedMultiplier;
    const healShare = Math.min(
      DELIVERY.healCap,
      DELIVERY.healBase + DELIVERY.healPerCombo * Math.max(0, state.combo - 1),
    );
    const heal = Math.round(state.spec.hp * healShare);

    state.cash += reward.cash + orderBonus;
    state.timer = Math.min(RUN.timeCap, state.timer + RUN.timePerDelivery);
    state.heat = Math.min(WANTED.maxHeat, state.heat + WANTED.heatPerDelivery);
    state.lastDeliveryAt = state.time;
    state.delivery.sinceDelivery = 0;
    state.bonusTimer = SCORING.orderBonusWindow;
    state.stats.deliveries += 1;
    state.stats.bestCombo = Math.max(state.stats.bestCombo, state.combo);
    if (reward.style) state.stats.styleDeliveries += 1;
    player.hp = Math.min(state.spec.hp, player.hp + heal);
    events.delivered = true;

    events.hits.push({
      x: hit.x,
      y: hit.y,
      z: hit.z,
      cash: reward.cash + orderBonus,
      earned: reward.base,
      bonus: reward.bonus + orderBonus,
      orderBonus,
      multiplier: appliedMultiplier,
      combo: state.combo,
      style: reward.style,
      heal,
    });
  }

  for (const miss of deliveryUpdate.misses) {
    state.combo = 0;
    state.stats.misses += 1;
    events.misses.push(miss);
  }

  updatePickups(state, dt, events);

  state.heat = coolDownHeat(
    state.heat,
    dt,
    state.time - state.lastDeliveryAt,
    nearestPoliceDistance(state),
  );

  const stars = starsForHeat(state.heat);
  if (stars !== state.stars) {
    events.starsDelta = stars - state.stars;
    state.stars = stars;
    state.stats.maxStars = Math.max(state.stats.maxStars, stars);
    events.starsChanged = true;
  }

  const cos = Math.cos(player.angle);
  const sin = Math.sin(player.angle);
  const lateral = -player.vx * sin + player.vy * cos;

  events.skidding =
    (Math.abs(lateral) > 2.8 && speed > 4) || (input.handbrake && speed > 2.5);

  state.stats.distance += speed * dt;

  if (updateBusted(state, dt, input.throttle)) {
    state.phase = 'busted';
    events.runEnded = 'busted';
    return;
  }

  if (player.hp <= 0) {
    player.hp = 0;
    state.phase = 'wrecked';
    events.wrecked = true;
    events.runEnded = 'wrecked';
    return;
  }

  if (state.timer <= 0) {
    state.timer = 0;
    state.phase = 'timeup';
    events.runEnded = 'timeup';
  }
}
