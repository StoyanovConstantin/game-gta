import { CAR_BODY, COLLISION, RUN } from '../content/balance';
import { collideWithWorld } from '../sim/collision';
import type { SimState } from '../sim/types';

/**
 * A run that outlives the Game scene so the rewarded "second chance" can
 * resume the same world instead of starting over. `bankedCash` prevents the
 * second payout from duplicating what was already written to the save.
 */
export interface RunSession {
  sim: SimState;
  bankedCash: number;
  endedOnce: boolean;
  usedSecondChance: boolean;
}

let active: RunSession | null = null;

export function startRunSession(sim: SimState): RunSession {
  active = { sim, bankedCash: 0, endedOnce: false, usedSecondChance: false };
  return active;
}

export function getRunSession(): RunSession | null {
  return active;
}

export function clearRunSession(): void {
  active = null;
}

/**
 * Puts the preserved world back into a playable state: full HP, no heat, a
 * short timer top-up and a safe position outside any building.
 */
export function reviveRun(session: RunSession): void {
  const sim = session.sim;
  const player = sim.player;

  sim.phase = 'running';
  sim.timer = Math.max(sim.timer, RUN.reviveTime);
  sim.heat = 0;
  sim.stars = 0;
  sim.combo = 0;
  sim.nitro = 1;
  sim.nitroRegenWait = 0;
  sim.nitroActive = false;
  sim.bonusTimer = 0;
  sim.bonusMultiplier = 0;
  sim.bustTimer = 0;
  sim.lastDeliveryAt = sim.time;
  sim.starChallenge = null;
  sim.police = [];
  sim.policeTimer = 2.5;

  player.hp = sim.spec.hp;
  player.vx = 0;
  player.vy = 0;

  sim.delivery.packages = [];
  sim.delivery.target = -1;
  sim.delivery.nextTimer = 0;
  sim.delivery.cooldown = 0;
  sim.delivery.aimed = false;

  // The car may have ended up inside a wall; push it out, and if it is truly
  // stuck, fall back to the original spawn point.
  for (let i = 0; i < 4; i++) {
    collideWithWorld(
      player,
      CAR_BODY.halfLength,
      CAR_BODY.halfWidth,
      sim.city.colliders,
      COLLISION.restitution,
      COLLISION.friction,
      COLLISION.iterations,
    );
  }

  if (
    player.x < 4 ||
    player.y < 4 ||
    player.x > sim.city.size - 4 ||
    player.y > sim.city.waterY - 4
  ) {
    player.x = sim.city.spawn.x;
    player.y = sim.city.spawn.y;
    player.angle = sim.city.spawn.angle;
  }

  session.usedSecondChance = true;
}
