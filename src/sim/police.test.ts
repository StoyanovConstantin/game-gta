import { describe, expect, it } from 'vitest';
import { POLICE, POLICE_KINDS } from '../content/balance';
import { generateCity } from './citygen';
import {
  pickPoliceKind,
  policeFleetSize,
  policeKindMix,
  policeKindQuota,
  policeSpeedEffective,
  policeSpeedFactor,
  policeSpeedFor,
  routeBetween,
} from './police';
import type { PoliceCar } from './types';
import { updateBusted, updatePolice } from './police';
import { createWorld } from './world';

const STEP = 1 / 60;

function fakeCop(x: number, y: number): PoliceCar {
  return {
    id: 999,
    kind: 'standard',
    x,
    y,
    angle: 0,
    vx: 0,
    vy: 0,
    speed: 0,
    mode: 'pursue',
    spawnGrace: 0,
    stun: 0,
    turn: null,
    pendingEdge: -1,
    directChase: false,
    halfLength: POLICE.halfLength,
    halfWidth: POLICE.halfWidth,
    mass: POLICE.mass,
    edge: 0,
    s: 0,
    route: [],
    routeTimer: 1,
    onLane: false,
  };
}

describe('police', () => {
  it('scales cruiser speed with the wanted level', () => {
    expect(policeSpeedFactor(1)).toBeLessThan(policeSpeedFactor(2));
    expect(policeSpeedFactor(3)).toBeGreaterThan(policeSpeedFactor(2));
  });

  it('makes the first wanted level 15 % faster than before', () => {
    // Old 1★ was 0.82 * 1.15; the 2★ tier was nudged to 0.96 for ordering.
    expect(policeSpeedFactor(1)).toBeCloseTo(0.94 * POLICE.speedBoost, 6);
    expect(policeSpeedFactor(2)).toBeCloseTo(0.96 * POLICE.speedBoost, 6);
  });

  it('unlocks fast cruisers at 3★ and heavy cruisers at 5★', () => {
    expect(policeKindMix(1)).toEqual(['standard']);
    expect(policeKindMix(2)).toEqual(['standard']);
    expect(policeKindMix(3)).toEqual(['standard', 'speed']);
    expect(policeKindMix(4)).toEqual(['standard', 'speed']);
    expect(policeKindMix(5)).toEqual(['standard', 'speed', 'heavy']);
    expect(policeKindMix(6)).toEqual(['standard', 'speed', 'heavy']);
  });

  it('splits the fleet across the allowed variants', () => {
    expect(policeFleetSize(0)).toBe(0);
    expect(policeFleetSize(6)).toBe(7);
    expect(policeKindQuota(6, 7)).toEqual({ standard: 3, speed: 2, heavy: 2 });
    expect(policeKindQuota(3, 4)).toEqual({ standard: 2, speed: 2, heavy: 0 });
  });

  it('keeps the fast cruiser at a fixed speed and the heavy at +20 % damage', () => {
    expect(POLICE_KINDS.speed.fixedSpeed).toBe(42);
    expect(POLICE_KINDS.heavy.damage).toBeCloseTo(1.2);
    expect(POLICE_KINDS.heavy.speed).toBe(1);

    // Same on 3★ and 6★: no wanted-level scaling for the fast variant.
    expect(policeSpeedFor('speed', 3)).toBe(policeSpeedFor('speed', 6));
    expect(policeSpeedFor('speed', 6) * POLICE.maxSpeed).toBeCloseTo(42);
    expect(policeSpeedFor('speed', 3) * POLICE.maxSpeed).toBeCloseTo(42);

    // The base cruiser still scales with stars.
    expect(policeSpeedFor('standard', 6)).toBeGreaterThan(policeSpeedFor('standard', 3));
    expect(policeSpeedFor('heavy', 3)).toBeCloseTo(policeSpeedFactor(3));
  });

  it('spawns the variant the fleet is short of', () => {
    const empty = { standard: 0, speed: 0, heavy: 0 };
    expect(pickPoliceKind(2, 3, empty)).toBe('standard');
    expect(pickPoliceKind(3, 4, { standard: 2, speed: 0, heavy: 0 })).toBe('speed');
    expect(pickPoliceKind(5, 7, { standard: 3, speed: 2, heavy: 0 })).toBe('heavy');
  });

  it('slows the whole fleet by 20 % on touch devices', () => {
    expect(POLICE.mobileSpeedScale).toBe(0.8);

    const desktop = policeSpeedEffective('standard', 6, true, 1);
    const mobile = policeSpeedEffective('standard', 6, true, POLICE.mobileSpeedScale);
    expect(mobile).toBeCloseTo(desktop * 0.8, 6);

    // The fixed-speed variant is scaled too.
    expect(policeSpeedEffective('speed', 3, true, 0.8) * POLICE.maxSpeed).toBeCloseTo(
      42 * 0.8,
      6,
    );
  });

  it('finds a connected route across the lane graph', () => {
    const city = generateCity(1337);
    const graph = city.lanes;
    const from = 0;
    const to = graph.nodes.length - 1;
    const route = routeBetween(graph, from, to);

    expect(route.length).toBeGreaterThan(0);
    expect(route[route.length - 1]).toBe(to);

    let current = from;
    for (const next of route) {
      const node = graph.nodes[current]!;
      const edge = node.edges.find((id) => graph.edges[id]!.nodeTo === next);
      expect(edge).toBeDefined();
      current = next;
    }
  });

  it('recycles a distant cruiser into the spawn ring around the player', () => {
    const state = createWorld(1337);
    state.stars = 1;
    state.policeTimer = 10;
    const cop = fakeCop(state.player.x + POLICE.recycleDistance + 60, state.player.y);
    cop.id = 4242;
    state.police = [cop];

    updatePolice(state, STEP);

    expect(state.police.some((car) => car.id === 4242)).toBe(false);
    for (const car of state.police) {
      const distance = Math.hypot(car.x - state.player.x, car.y - state.player.y);
      expect(distance).toBeLessThanOrEqual(POLICE.spawnDistanceMax + 5);
    }
  });

  it('busts a stationary player pinned by a cop for three seconds', () => {
    const state = createWorld(1337);
    state.police = [fakeCop(state.player.x + 3, state.player.y)];
    state.player.vx = 0;
    state.player.vy = 0;

    let busted = false;
    for (let i = 0; i < Math.ceil((POLICE.bustHold + 0.5) / STEP); i++) {
      busted = updateBusted(state, STEP);
    }

    expect(busted).toBe(true);
    expect(state.bustTimer).toBeGreaterThanOrEqual(POLICE.bustHold);
  });

  it('does not bust a moving player', () => {
    const state = createWorld(1337);
    state.police = [fakeCop(state.player.x + 3, state.player.y)];
    state.player.vx = 12;
    state.player.vy = 0;

    for (let i = 0; i < 400; i++) expect(updateBusted(state, STEP, 1)).toBe(false);
  });
});
