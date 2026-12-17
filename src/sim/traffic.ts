import { TRAFFIC } from '../content/balance';
import { NPC_VEHICLE_KEYS, VISUALS, type VisualKey } from '../content/visuals';
import { angleDelta, clamp, damp } from '../core/math';
import type { Rng } from '../core/rng';
import type { City } from './city';
import { advanceLaneTurn, makeLaneTurn } from './laneTurn';
import { laneAngle, lanePoint, nextTrafficLane } from './lanes';
import type { SimState, TrafficCar } from './types';

function carSize(key: VisualKey): { halfLength: number; halfWidth: number } {
  const size = VISUALS[key].size;
  return { halfLength: size.w / 2, halfWidth: size.d / 2 };
}

interface LaneSlot {
  edge: number;
  s: number;
}

/** Picks a free point on a lane within the requested distance band from the player. */
export function pickLaneSlot(
  city: City,
  player: { x: number; y: number },
  rng: Rng,
  traffic: readonly TrafficCar[],
  minDistance: number,
  maxDistance: number,
  clearance = TRAFFIC.spawnClearance,
): LaneSlot {
  const graph = city.lanes;
  let fallback: LaneSlot = { edge: 0, s: 0 };

  for (let attempt = 0; attempt < 120; attempt++) {
    const edgeId = rng.int(0, graph.edges.length - 1);
    const edge = graph.edges[edgeId];
    if (!edge || edge.length < 12) continue;

    const s = rng.float(2, edge.length - 2);
    const point = lanePoint(graph, edgeId, s);
    const slot = { edge: edgeId, s };
    fallback = slot;

    const distance = Math.hypot(point.x - player.x, point.y - player.y);
    if (distance < minDistance || distance > maxDistance) continue;

    let clear = true;
    for (const other of traffic) {
      if (Math.hypot(other.x - point.x, other.y - point.y) < clearance) {
        clear = false;
        break;
      }
    }
    if (clear) return slot;
  }

  return fallback;
}

function placeCar(car: TrafficCar, city: City, slot: LaneSlot, snap: boolean): void {
  car.edge = slot.edge;
  car.s = slot.s;
  car.turn = null;
  car.pendingEdge = -1;

  const point = lanePoint(city.lanes, car.edge, car.s);
  const angle = laneAngle(city.lanes, car.edge);

  if (snap) {
    car.x = point.x;
    car.y = point.y;
    car.angle = angle;
  }
  car.speed = 0;
}

function makeCar(rng: Rng, id: number, slot: LaneSlot): TrafficCar {
  const key = rng.pick(NPC_VEHICLE_KEYS);
  const size = carSize(key);

  return {
    id,
    key,
    x: 0,
    y: 0,
    angle: 0,
    vx: 0,
    vy: 0,
    turn: null,
    pendingEdge: -1,
    speed: 0,
    edge: slot.edge,
    s: slot.s,
    ...size,
    mass: TRAFFIC.mass,
  };
}

/** Spawns the initial traffic ring around the player. */
export function createTraffic(state: SimState, count = TRAFFIC.count): TrafficCar[] {
  const cars: TrafficCar[] = [];

  for (let id = 0; id < count; id++) {
    const slot = pickLaneSlot(
      state.city,
      state.player,
      state.rng,
      cars,
      TRAFFIC.spawnMin,
      TRAFFIC.spawnMax,
    );
    const car = makeCar(state.rng, id, slot);
    placeCar(car, state.city, slot, true);
    cars.push(car);
  }

  return cars;
}

function recycleCar(state: SimState, car: TrafficCar): void {
  const slot = pickLaneSlot(
    state.city,
    state.player,
    state.rng,
    state.traffic,
    TRAFFIC.spawnMin,
    TRAFFIC.spawnMax,
  );
  placeCar(car, state.city, slot, true);
}

function leaderAhead(state: SimState, car: TrafficCar): { gap: number; speed: number } {
  const edge = state.city.lanes.edges[car.edge];
  if (!edge) return { gap: Number.POSITIVE_INFINITY, speed: 0 };

  let gap = Number.POSITIVE_INFINITY;
  let speed = 0;

  for (const other of state.traffic) {
    if (other.id === car.id || other.edge !== car.edge) continue;
    const d = other.s - car.s;
    const bumperGap = d - other.halfLength - car.halfLength;
    if (d > 0 && bumperGap < gap) {
      gap = bumperGap;
      speed = other.speed;
    }
  }

  const player = state.player;
  const rx = player.x - car.x;
  const ry = player.y - car.y;
  const longitudinal = rx * edge.dirX + ry * edge.dirY;
  const lateral = -rx * edge.dirY + ry * edge.dirX;

  if (longitudinal > 0 && longitudinal < 32 && Math.abs(lateral) < 2.3) {
    const bumperGap = longitudinal - car.halfLength - 2.0;
    if (bumperGap < gap) {
      gap = bumperGap;
      speed = Math.max(0, player.vx * edge.dirX + player.vy * edge.dirY);
    }
  }

  return { gap, speed };
}

/** One fixed step of lane traffic. Pure, deterministic given the same rng stream. */
export function updateTraffic(state: SimState, dt: number): void {
  const graph = state.city.lanes;

  for (const car of state.traffic) {
    if (car.turn) {
      const point = advanceLaneTurn(car.turn, dt);
      car.x = point.x;
      car.y = point.y;
      car.angle = point.angle;
      car.vx = Math.cos(car.angle) * car.speed;
      car.vy = Math.sin(car.angle) * car.speed;

      if (point.done) {
        car.edge = car.turn.edge;
        car.s = car.turn.s;
        car.turn = null;
      }
      if (Math.hypot(car.x - state.player.x, car.y - state.player.y) > TRAFFIC.recycleDistance) {
        recycleCar(state, car);
      }
      continue;
    }

    const edge = graph.edges[car.edge];
    if (!edge) continue;

    // Decide and start the arc before the car reaches the junction.
    if (car.pendingEdge < 0 && edge.length - car.s <= TRAFFIC.turnLookahead) {
      car.pendingEdge = nextTrafficLane(graph, car.edge, state.rng);
      const pending = graph.edges[car.pendingEdge];
      if (pending && pending.axis !== edge.axis) {
        const entryS = Math.min(TRAFFIC.turnExitOffset, pending.length * 0.5);
        const to = lanePoint(graph, car.pendingEdge, entryS);
        car.turn = makeLaneTurn(
          car.x,
          car.y,
          car.angle,
          to.x,
          to.y,
          laneAngle(graph, car.pendingEdge),
          car.pendingEdge,
          entryS,
          car.speed,
        );
        car.pendingEdge = -1;
        continue;
      }
    }

    let desired = edge.major ? TRAFFIC.laneSpeedMajor : TRAFFIC.laneSpeedMinor;
    const remaining = edge.length - car.s;
    if (remaining < TRAFFIC.junctionSlowdown) desired *= TRAFFIC.junctionFactor;

    const leader = leaderAhead(state, car);
    const v = car.speed;

    let accel = TRAFFIC.accel * (1 - Math.pow(v / Math.max(1, desired), 4));

    if (Number.isFinite(leader.gap)) {
      const gap = Math.max(0.4, leader.gap);
      const closing = v - leader.speed;
      const desiredGap =
        TRAFFIC.minGap +
        Math.max(0, v * TRAFFIC.headway + (v * closing) / (2 * Math.sqrt(TRAFFIC.accel * TRAFFIC.decel)));
      accel -= TRAFFIC.accel * Math.pow(desiredGap / gap, 2);
    }

    accel = clamp(accel, -TRAFFIC.decel * 2.2, TRAFFIC.accel);
    car.speed = Math.max(0, car.speed + accel * dt);
    car.s += car.speed * dt;

    if (car.s >= edge.length) {
      const overflow = car.s - edge.length;
      const chosen = car.pendingEdge >= 0 ? car.pendingEdge : nextTrafficLane(graph, car.edge, state.rng);
      car.pendingEdge = -1;
      if (chosen < 0) {
        recycleCar(state, car);
        continue;
      }
      const chosenEdge = graph.edges[chosen];

      if (chosenEdge) {
        let newS = overflow;
        if (newS > chosenEdge.length) newS = chosenEdge.length * 0.5;

        const to = lanePoint(graph, chosen, newS);
        const toAngle = laneAngle(graph, chosen);
        if (Math.abs(angleDelta(car.angle, toAngle)) < 0.15) {
          car.edge = chosen;
          car.s = newS;
        } else {
          car.turn = makeLaneTurn(
            car.x,
            car.y,
            car.angle,
            to.x,
            to.y,
            toAngle,
            chosen,
            newS,
            car.speed,
          );
          continue;
        }
      } else {
        car.s = 0;
      }
    }

    const point = lanePoint(graph, car.edge, car.s);
    const targetAngle = laneAngle(graph, car.edge);

    car.x = damp(car.x, point.x, 12, dt);
    car.y = damp(car.y, point.y, 12, dt);
    car.angle += angleDelta(car.angle, targetAngle) * (1 - Math.exp(-10 * dt));

    car.vx = Math.cos(car.angle) * car.speed;
    car.vy = Math.sin(car.angle) * car.speed;

    if (Math.hypot(car.x - state.player.x, car.y - state.player.y) > TRAFFIC.recycleDistance) {
      recycleCar(state, car);
    }
  }
}
