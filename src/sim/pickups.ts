import { PICKUP } from '../content/balance';
import { lanePoint } from './lanes';
import type { Pickup, PickupKind, SimState } from './types';
import { removeStar } from './wanted';

export interface PickupCollected {
  kind: PickupKind;
  x: number;
  y: number;
  /** HP restored by a heart, 0 for other pickups. */
  heal: number;
  /** Clean-getaway window for a star, 0 for other pickups. */
  duration: number;
  /** Nitro tank share restored by a canister, 0 for other pickups. */
  nitro: number;
}

export type StarResult = 'started' | 'success' | 'fail' | null;

/** Fields shared with `StepEvents`; kept separate to avoid a module cycle. */
export interface PickupEvents {
  carHit: boolean;
  delivered: boolean;
  pickups: PickupCollected[];
  starResult: StarResult;
}

let nextPickupId = 1;

function spawnPickup(state: SimState): Pickup | null {
  const graph = state.city.lanes;

  for (let attempt = 0; attempt < 80; attempt++) {
    const edgeId = state.rng.int(0, graph.edges.length - 1);
    const edge = graph.edges[edgeId];
    if (!edge || edge.length < 18) continue;

    const s = state.rng.float(3, edge.length - 3);
    const point = lanePoint(graph, edgeId, s);
    const distance = Math.hypot(point.x - state.player.x, point.y - state.player.y);
    if (distance < PICKUP.minDistance || distance > PICKUP.maxDistance) continue;

    let clear = true;
    for (const other of state.pickups) {
      if (Math.hypot(other.x - point.x, other.y - point.y) < 16) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;

    const star =
      state.stars > 0 &&
      state.starChallenge === null &&
      state.rng.chance(PICKUP.starChance);
    const life = state.rng.float(PICKUP.lifeMin, PICKUP.lifeMax);

    let kind: PickupKind = 'heart';
    if (star) {
      kind = 'star';
    } else {
      const wantsNitro = state.nitro < 0.999;
      const wantsHeart = state.player.hp < state.spec.hp;
      if (wantsNitro && (!wantsHeart || state.rng.chance(PICKUP.nitroChance))) {
        kind = 'nitro';
      }
    }

    return {
      id: nextPickupId++,
      kind,
      x: point.x,
      y: point.y,
      life,
      maxLife: life,
    };
  }

  return null;
}

/**
 * Spawns and collects hearts, nitro canisters and wanted-star pickups, and runs the
 * "clean getaway": after a star pickup the player must avoid every car hit for
 * 10–15 s, otherwise the star is lost. Deliveries no longer cancel the chase.
 */
export function updatePickups(state: SimState, dt: number, events: PickupEvents): void {
  if (state.starChallenge) {
    if (events.carHit) {
      state.starChallenge = null;
      events.starResult = 'fail';
    } else {
      state.starChallenge.timer -= dt;
      if (state.starChallenge.timer <= 0) {
        state.heat = removeStar(state.heat);
        state.starChallenge = null;
        events.starResult = 'success';
      }
    }
  }

  state.pickupTimer -= dt;
  if (state.pickupTimer <= 0) {
    if (state.pickups.length < PICKUP.maxActive) {
      const pickup = spawnPickup(state);
      if (pickup) state.pickups.push(pickup);
    }
    state.pickupTimer = state.rng.float(PICKUP.spawnMin, PICKUP.spawnMax);
  }

  const maxHp = state.spec.hp;

  for (let i = state.pickups.length - 1; i >= 0; i--) {
    const pickup = state.pickups[i]!;
    pickup.life -= dt;
    if (pickup.life <= 0) {
      state.pickups.splice(i, 1);
      continue;
    }

    const distance = Math.hypot(pickup.x - state.player.x, pickup.y - state.player.y);
    if (distance > PICKUP.radius) continue;

    if (pickup.kind === 'heart') {
      if (state.player.hp >= maxHp) continue;
      const heal = Math.max(1, Math.round(maxHp * PICKUP.heartHeal));
      state.player.hp = Math.min(maxHp, state.player.hp + heal);
      events.pickups.push({
        kind: 'heart',
        x: pickup.x,
        y: pickup.y,
        heal,
        duration: 0,
        nitro: 0,
      });
      state.pickups.splice(i, 1);
      continue;
    }

    if (pickup.kind === 'nitro') {
      if (state.nitro >= 1) continue;
      const before = state.nitro;
      state.nitro = Math.min(1, before + PICKUP.nitroRefill);
      events.pickups.push({
        kind: 'nitro',
        x: pickup.x,
        y: pickup.y,
        heal: 0,
        duration: 0,
        nitro: state.nitro - before,
      });
      state.pickups.splice(i, 1);
      continue;
    }

    if (state.stars <= 0) continue;
    const duration = state.rng.float(PICKUP.starWindowMin, PICKUP.starWindowMax);
    state.starChallenge = { timer: duration, duration };
    events.pickups.push({
      kind: 'star',
      x: pickup.x,
      y: pickup.y,
      heal: 0,
      duration,
      nitro: 0,
    });
    events.starResult = 'started';
    state.pickups.splice(i, 1);
  }
}
