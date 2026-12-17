import { COLLISION, POLICE, POLICE_KINDS, POLICE_MIX, SURFACE } from '../content/balance';
import type { PoliceKind } from '../content/balance';
import { angleDelta, clamp, damp, moveTowards } from '../core/math';
import { collideWithWorld } from './collision';
import { advanceLaneTurn, makeLaneTurn } from './laneTurn';
import type { LaneGraph } from './lanes';
import { laneAngle, lanePoint, nextLane } from './lanes';
import { isOnRoad } from './surface';
import type { PoliceCar, SimState } from './types';

let nextPoliceId = 1;

/** 1★ cruisers are slower, 3★ cruisers are noticeably faster. */
export function policeSpeedFactor(stars: number): number {
  const index = Math.max(0, Math.min(POLICE.speedByStars.length - 1, Math.round(stars)));
  return (POLICE.speedByStars[index] ?? 1) * POLICE.speedBoost;
}

/** Cruiser variants allowed at this wanted level. 3★ adds fast, 5★ adds heavy. */
export function policeKindMix(stars: number): readonly PoliceKind[] {
  const index = Math.max(0, Math.min(POLICE_MIX.length - 1, Math.round(stars)));
  return POLICE_MIX[index] ?? POLICE_MIX[0]!;
}

/** Number of cruisers the fleet tries to keep on the road. */
export function policeFleetSize(stars: number): number {
  return stars > 0 ? Math.min(stars + POLICE.extraCars, POLICE.maxCars) : 0;
}

/**
 * Speed multiplier applied to lane speed, acceleration and the direct-chase
 * cap. Standard/heavy cruisers scale with stars; a variant with an absolute
 * `fixedSpeed` ignores the star curve entirely.
 */
export function policeSpeedFor(kind: PoliceKind, stars: number): number {
  const stats = POLICE_KINDS[kind];
  if (stats.fixedSpeed !== undefined) return stats.fixedSpeed / POLICE.maxSpeed;
  return policeSpeedFactor(stars) * stats.speed;
}

/**
 * Effective cruiser speed factor: wanted level, variant, surface and the
 * device difficulty scale (mobile runs the fleet slower).
 */
export function policeSpeedEffective(
  kind: PoliceKind,
  stars: number,
  onRoad: boolean,
  mobileScale: number = 1,
): number {
  return policeSpeedFor(kind, stars) * (onRoad ? 1 : SURFACE.offRoadSpeed) * mobileScale;
}

/** Extra damage multiplier of the cruiser variant. */
export function policeDamageFor(kind: PoliceKind): number {
  return POLICE_KINDS[kind].damage;
}

/**
 * Round-robin quota so a fleet of `fleet` cruisers is split evenly between the
 * variants allowed at this wanted level (e.g. 7 cops at 6★ = 3/2/2).
 */
export function policeKindQuota(
  stars: number,
  fleet: number,
): Record<PoliceKind, number> {
  const mix = policeKindMix(stars);
  const quota: Record<PoliceKind, number> = { standard: 0, speed: 0, heavy: 0 };
  for (let i = 0; i < fleet; i++) quota[mix[i % mix.length]!] += 1;
  return quota;
}

/** Picks the variant the current fleet is short of; ties keep the mix order. */
export function pickPoliceKind(
  stars: number,
  fleet: number,
  counts: Readonly<Record<PoliceKind, number>>,
): PoliceKind {
  const mix = policeKindMix(stars);
  const quota = policeKindQuota(stars, fleet);
  let best = mix[0]!;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const kind of mix) {
    const score = quota[kind] - counts[kind];
    if (score > bestScore) {
      bestScore = score;
      best = kind;
    }
  }

  return best;
}

function countPoliceKinds(police: readonly PoliceCar[]): Record<PoliceKind, number> {
  const counts: Record<PoliceKind, number> = { standard: 0, speed: 0, heavy: 0 };
  for (const cop of police) counts[cop.kind] += 1;
  return counts;
}

function nearestNode(graph: LaneGraph, x: number, y: number): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const node of graph.nodes) {
    const distance = Math.hypot(node.x - x, node.y - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = node.id;
    }
  }
  return best;
}

/** BFS over directed lane nodes. Returns nodes to visit after `from`. */
export function routeBetween(graph: LaneGraph, from: number, to: number): number[] {
  if (from === to) return [];

  const count = graph.nodes.length;
  const previous = new Int32Array(count).fill(-1);
  const visited = new Uint8Array(count);
  const queue: number[] = [from];
  visited[from] = 1;

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head]!;
    if (current === to) break;

    const node = graph.nodes[current];
    if (!node) continue;

    for (const edgeId of node.edges) {
      const edge = graph.edges[edgeId];
      if (!edge || edge.nodeFrom !== current) continue;
      const next = edge.nodeTo;
      if (visited[next]) continue;
      visited[next] = 1;
      previous[next] = current;
      queue.push(next);
    }
  }

  if (!visited[to]) return [];

  const route: number[] = [];
  let cursor = to;
  while (cursor !== from && cursor >= 0) {
    route.push(cursor);
    cursor = previous[cursor]!;
  }
  route.reverse();
  return route;
}

function nearestLane(
  graph: LaneGraph,
  x: number,
  y: number,
): { edge: number; s: number } {
  let best = { edge: 0, s: 0 };
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const edge of graph.edges) {
    const along = edge.axis === 'v' ? y : x;
    const s = clamp(along - edge.from, 0, edge.length);
    const point = lanePoint(graph, edge.id, s);
    const distance = Math.hypot(point.x - x, point.y - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { edge: edge.id, s };
    }
  }

  return best;
}

/**
 * Chase mode: ignore route/turn restrictions and take any outgoing lane whose
 * far end is closest to the player. This lets cruisers U-turn or cut across.
 */
function pickChaseEdge(
  graph: LaneGraph,
  edgeId: number,
  targetX: number,
  targetY: number,
): number {
  const edge = graph.edges[edgeId];
  if (!edge) return -1;

  const node = graph.nodes[edge.nodeTo];
  if (!node) return -1;

  const outgoing = node.edges.filter((id) => graph.edges[id]?.nodeFrom === node.id);
  if (outgoing.length === 0) return -1;

  let best = outgoing[0]!;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const id of outgoing) {
    const next = graph.edges[id]!;
    const after = graph.nodes[next.nodeTo]!;
    const distance = Math.hypot(after.x - targetX, after.y - targetY);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = id;
    }
  }
  return best;
}

/** Picks the outgoing lane that follows the route, or the road closest to the player. */
function pickRouteEdge(
  graph: LaneGraph,
  edgeId: number,
  route: readonly number[],
  targetX: number,
  targetY: number,
): number {
  const edge = graph.edges[edgeId];
  if (!edge) return -1;

  const node = graph.nodes[edge.nodeTo];
  if (!node) return -1;

  const outgoing = node.edges.filter((id) => graph.edges[id]?.nodeFrom === node.id);
  if (outgoing.length === 0) return -1;

  const wanted = route[0];
  if (wanted !== undefined) {
    const following = outgoing.find((id) => graph.edges[id]?.nodeTo === wanted);
    if (following !== undefined) return following;
  }

  const reverse = outgoing.find((id) => {
    const other = graph.edges[id];
    return other !== undefined && other.nodeTo === edge.nodeFrom && other.axis === edge.axis;
  });
  const choices = outgoing.filter((id) => id !== reverse);
  const pool = choices.length > 0 ? choices : outgoing;

  let best = pool[0]!;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const id of pool) {
    const next = graph.edges[id]!;
    const nodeAfter = graph.nodes[next.nodeTo]!;
    const distance = Math.hypot(nodeAfter.x - targetX, nodeAfter.y - targetY);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = id;
    }
  }
  return best;
}

function spawnPolice(state: SimState, kind: PoliceKind): PoliceCar | null {
  const graph = state.city.lanes;
  const player = state.player;

  for (let attempt = 0; attempt < 80; attempt++) {
    const edgeId = state.rng.int(0, graph.edges.length - 1);
    const edge = graph.edges[edgeId];
    if (!edge || edge.length < 16) continue;

    const s = state.rng.float(3, edge.length - 3);
    const point = lanePoint(graph, edgeId, s);
    const distance = Math.hypot(point.x - player.x, point.y - player.y);
    if (distance < POLICE.spawnDistanceMin || distance > POLICE.spawnDistanceMax) continue;

    let clear = true;
    for (const other of state.police) {
      if (Math.hypot(other.x - point.x, other.y - point.y) < 16) {
        clear = false;
        break;
      }
    }
    for (const car of state.traffic) {
      if (Math.hypot(car.x - point.x, car.y - point.y) < 8) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;

    return {
      id: nextPoliceId++,
      kind,
      x: point.x,
      y: point.y,
      angle: laneAngle(graph, edgeId),
      vx: 0,
      vy: 0,
      speed: 8,
      mode: 'seek',
      spawnGrace: POLICE.spawnGrace,
      stun: 0,
      turn: null,
      pendingEdge: -1,
      directChase: false,
      halfLength: POLICE.halfLength,
      halfWidth: POLICE.halfWidth,
      mass: POLICE.mass,
      edge: edgeId,
      s,
      route: [],
      routeTimer: 0,
      onLane: true,
    };
  }

  return null;
}

function updateLaneRoute(state: SimState, cop: PoliceCar, dt: number): void {
  cop.routeTimer -= dt;
  if (cop.routeTimer > 0) return;

  cop.routeTimer = POLICE.routeInterval;
  const graph = state.city.lanes;
  const edge = graph.edges[cop.edge];
  const from = edge ? edge.nodeTo : nearestNode(graph, cop.x, cop.y);
  const to = nearestNode(graph, state.player.x, state.player.y);
  cop.route = routeBetween(graph, from, to);
}

/** Drives along the lane graph until the player is close enough to ram directly. */
function driveOnLane(state: SimState, cop: PoliceCar, dt: number): void {
  const graph = state.city.lanes;
  let edge = graph.edges[cop.edge];
  if (!edge) {
    const slot = nearestLane(graph, cop.x, cop.y);
    cop.edge = slot.edge;
    cop.s = slot.s;
    edge = graph.edges[cop.edge]!;
  }

  updateLaneRoute(state, cop, dt);

  // Choose/start the turn before reaching the junction, not after.
  if (cop.pendingEdge < 0 && edge.length - cop.s <= POLICE.turnLookahead) {
    const next =
      state.stars > 0
        ? pickChaseEdge(graph, cop.edge, state.player.x, state.player.y)
        : pickRouteEdge(graph, cop.edge, cop.route, state.player.x, state.player.y);
    cop.pendingEdge = next >= 0 ? next : nextLane(graph, cop.edge, state.rng);

    const pending = graph.edges[cop.pendingEdge];
    if (pending) {
      const toAngle = laneAngle(graph, cop.pendingEdge);
      if (Math.abs(angleDelta(cop.angle, toAngle)) > 0.15) {
        const entryS = Math.min(POLICE.turnExitOffset, pending.length * 0.5);
        const to = lanePoint(graph, cop.pendingEdge, entryS);
        cop.turn = makeLaneTurn(
          cop.x,
          cop.y,
          cop.angle,
          to.x,
          to.y,
          toAngle,
          cop.pendingEdge,
          entryS,
          cop.speed,
        );
        cop.pendingEdge = -1;
        return;
      }
    }
  }

  const road = isOnRoad(state.city, cop.x, cop.y);
  const factor = policeSpeedEffective(cop.kind, state.stars, road, state.policeSpeedScale);
  let desired = (edge.major ? POLICE.laneSpeedMajor : POLICE.laneSpeedMinor) * factor;
  // Patrol cars slow at junctions; a chase ignores that rule.
  if (state.stars === 0 && edge.length - cop.s < 13) desired *= POLICE.laneSlowdown;

  cop.speed = moveTowards(cop.speed, desired, POLICE.accel * factor * dt);
  cop.s += cop.speed * dt;

  if (cop.s >= edge.length) {
    const overflow = cop.s - edge.length;
    const next =
      cop.pendingEdge >= 0
        ? cop.pendingEdge
        : state.stars > 0
          ? pickChaseEdge(graph, cop.edge, state.player.x, state.player.y)
          : pickRouteEdge(graph, cop.edge, cop.route, state.player.x, state.player.y);
    cop.pendingEdge = -1;
    const chosen = next >= 0 ? next : nextLane(graph, cop.edge, state.rng);
    const chosenEdge = graph.edges[chosen];

    if (chosenEdge) {
      const newS = Math.min(overflow, chosenEdge.length);
      const to = lanePoint(graph, chosen, newS);
      const toAngle = laneAngle(graph, chosen);
      if (cop.route[0] === chosenEdge.nodeTo) cop.route.shift();

      if (Math.abs(angleDelta(cop.angle, toAngle)) < 0.15) {
        cop.edge = chosen;
        cop.s = newS;
      } else {
        cop.turn = makeLaneTurn(
          cop.x,
          cop.y,
          cop.angle,
          to.x,
          to.y,
          toAngle,
          chosen,
          newS,
          cop.speed,
        );
        return;
      }
    } else {
      cop.s = 0;
    }
  }

  const point = lanePoint(graph, cop.edge, cop.s);
  const angle = laneAngle(graph, cop.edge);

  cop.x = damp(cop.x, point.x, 14, dt);
  cop.y = damp(cop.y, point.y, 14, dt);
  cop.angle += angleDelta(cop.angle, angle) * (1 - Math.exp(-12 * dt));
  cop.vx = Math.cos(cop.angle) * cop.speed;
  cop.vy = Math.sin(cop.angle) * cop.speed;
}

function updateCop(state: SimState, cop: PoliceCar, dt: number): void {
  const player = state.player;
  const dx = player.x - cop.x;
  const dy = player.y - cop.y;
  const distance = Math.hypot(dx, dy);

  cop.spawnGrace = Math.max(0, cop.spawnGrace - dt);

  if (cop.stun > 0) {
    cop.stun = Math.max(0, cop.stun - dt);
    cop.speed = 0;
    cop.vx *= Math.exp(-3 * dt);
    cop.vy *= Math.exp(-3 * dt);
    cop.x += cop.vx * dt;
    cop.y += cop.vy * dt;
    return;
  }

  if (cop.turn) {
    const point = advanceLaneTurn(cop.turn, dt);
    cop.x = point.x;
    cop.y = point.y;
    cop.angle = point.angle;
    cop.vx = Math.cos(cop.angle) * cop.speed;
    cop.vy = Math.sin(cop.angle) * cop.speed;
    if (point.done) {
      cop.edge = cop.turn.edge;
      cop.s = cop.turn.s;
      cop.turn = null;
    }
    return;
  }

  // Only snap a cruiser back to the lane graph when it is actually on asphalt.
  // An off-road cop that hit a building keeps chasing directly instead of
  // teleporting to the nearest lane; updatePolice despawns it beyond the radius.
  if (
    !cop.directChase &&
    distance > POLICE.directRange &&
    isOnRoad(state.city, cop.x, cop.y)
  ) {
    if (!cop.onLane) {
      const slot = nearestLane(state.city.lanes, cop.x, cop.y);
      cop.edge = slot.edge;
      cop.s = slot.s;
      cop.routeTimer = 0;
      cop.onLane = true;
    }
    cop.mode = 'seek';
    driveOnLane(state, cop, dt);
    return;
  }

  // Lock direct pursuit: after the cop has closed in, it does not fall back
  // to lane-following even if the player opens the gap again.
  cop.directChase = true;
  cop.onLane = false;
  if (playerSpeed(state) < 3 && distance < 16) cop.mode = 'block';
  else if (distance < POLICE.ramDistance) cop.mode = 'ram';
  else cop.mode = 'pursue';

  let targetX = player.x;
  let targetY = player.y;

  if (cop.mode === 'ram') {
    const lead = clamp(distance / 70, 0, 0.55);
    targetX = player.x + player.vx * lead;
    targetY = player.y + player.vy * lead;
  } else if (cop.mode === 'block') {
    targetX = player.x + Math.cos(player.angle) * 5;
    targetY = player.y + Math.sin(player.angle) * 5;
  }

  // Fan out instead of stacking two cruisers on the same point.
  for (const other of state.police) {
    if (other.id === cop.id) continue;
    const sx = cop.x - other.x;
    const sy = cop.y - other.y;
    const spacing = Math.hypot(sx, sy);
    if (spacing > 0.01 && spacing < 7) {
      targetX += (sx / spacing) * (7 - spacing) * 1.4;
      targetY += (sy / spacing) * (7 - spacing) * 1.4;
    }
  }

  const desiredAngle = Math.atan2(targetY - cop.y, targetX - cop.x);
  const turn = clamp(angleDelta(cop.angle, desiredAngle) * 5, -POLICE.turnRate, POLICE.turnRate);
  const turnScale = clamp(cop.speed / 7, 0.25, 1);
  cop.angle += turn * turnScale * dt;

  const road = isOnRoad(state.city, cop.x, cop.y);
  const factor = policeSpeedEffective(cop.kind, state.stars, road, state.policeSpeedScale);
  let desiredSpeed: number = POLICE.maxSpeed * factor;
  const error = Math.abs(angleDelta(cop.angle, desiredAngle));
  if (error > 0.9) desiredSpeed = 9 * factor;
  else if (error > 0.45) desiredSpeed *= 0.65;

  if (cop.mode === 'block') {
    desiredSpeed =
      distance > POLICE.blockDistance ? Math.min(12 * factor, playerSpeed(state) + 2) : 0;
  }
  if (cop.mode === 'ram' && distance < 7) {
    // Aim a few m/s above the player so the cop bumps and passes instead of
    // gluing itself to the bumper at exactly the player's speed.
    desiredSpeed = Math.min(
      POLICE.maxSpeed * factor,
      Math.max(6, playerSpeed(state) + POLICE.ramOvershoot),
    );
  }

  const rate = desiredSpeed > cop.speed ? POLICE.accel * factor : POLICE.brake;
  cop.speed = moveTowards(cop.speed, desiredSpeed, rate * dt);

  cop.vx = Math.cos(cop.angle) * cop.speed;
  cop.vy = Math.sin(cop.angle) * cop.speed;
  cop.x += cop.vx * dt;
  cop.y += cop.vy * dt;

  const impact = collideWithWorld(
    cop,
    cop.halfLength,
    cop.halfWidth,
    state.city.colliders,
    COLLISION.restitution,
    COLLISION.friction,
    COLLISION.iterations,
  );

  if (impact) {
    cop.speed *= 0.55;
    cop.onLane = false;
  }
}

function playerSpeed(state: SimState): number {
  return Math.hypot(state.player.vx, state.player.vy);
}

/** Maintains the police fleet and drives each cruiser. */
export function updatePolice(state: SimState, dt: number): void {
  const desired = policeFleetSize(state.stars);
  const mix = policeKindMix(state.stars);
  state.policeTimer = Math.max(0, state.policeTimer - dt);

  for (let i = state.police.length - 1; i >= 0; i--) {
    const cop = state.police[i]!;
    const distance = Math.hypot(cop.x - state.player.x, cop.y - state.player.y);
    if (state.police.length > desired || distance > POLICE.despawnDistance || state.stars === 0) {
      state.police.splice(i, 1);
      continue;
    }

    // A cruiser this far away is off-screen and effectively lost: drop it into
    // a fresh lane slot inside the spawn ring around the player instead of
    // letting it drive across half the city.
    if (distance > POLICE.recycleDistance) {
      const replacement = spawnPolice(state, cop.kind);
      if (replacement) state.police[i] = replacement;
      else state.policeTimer = Math.max(state.policeTimer, 0.5);
    }
  }

  // Wanted level dropped: elite cruisers fall back to the base variant instead
  // of vanishing mid-chase. New spawns then restore the tier composition.
  for (const cop of state.police) {
    if (!mix.includes(cop.kind)) cop.kind = 'standard';
  }

  const counts = countPoliceKinds(state.police);
  while (state.police.length < desired && state.policeTimer <= 0) {
    const kind = pickPoliceKind(state.stars, desired, counts);
    const cop = spawnPolice(state, kind);
    if (!cop) {
      // The player may be far from any road; retry later instead of every frame.
      state.policeTimer = 0.5;
      break;
    }
    state.police.push(cop);
    counts[kind] += 1;
    state.policeTimer = POLICE.spawnCooldown;
  }

  for (const cop of state.police) updateCop(state, cop, dt);
}

/**
 * True when the player has been pinned long enough to be busted.
 * `throttle` is the raw input: a player who is not trying to escape is pinned
 * even if ramming cops keep nudging the car around.
 */
export function updateBusted(state: SimState, dt: number, throttle = 0): boolean {
  let nearest = Number.POSITIVE_INFINITY;
  for (const cop of state.police) {
    if (cop.stun > 0) continue;
    nearest = Math.min(nearest, Math.hypot(cop.x - state.player.x, cop.y - state.player.y));
  }

  const speed = playerSpeed(state);
  // No throttle means the player is not trying to escape; ramming jitter must
  // not reset the timer every time a cop bumps the car.
  const coasting = Math.abs(throttle) < 0.1;
  const pinned = nearest <= POLICE.bustRadius && (speed <= POLICE.bustSpeed || coasting);
  state.bustTimer = pinned ? state.bustTimer + dt : Math.max(0, state.bustTimer - dt * 0.6);

  return state.bustTimer >= POLICE.bustHold;
}
