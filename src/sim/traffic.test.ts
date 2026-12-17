import { describe, expect, it } from 'vitest';
import { TRAFFIC } from '../content/balance';
import { lanePoint } from './lanes';
import { updateTraffic } from './traffic';
import { createWorld } from './world';

const STEP = 1 / 60;

describe('traffic', () => {
  it('spawns the configured number of cars on lanes', () => {
    const state = createWorld(1337);
    expect(state.traffic).toHaveLength(TRAFFIC.count);

    for (const car of state.traffic) {
      const point = lanePoint(state.city.lanes, car.edge, car.s);
      expect(Math.hypot(car.x - point.x, car.y - point.y)).toBeLessThan(0.01);
      expect(Number.isFinite(car.speed)).toBe(true);
    }
  });

  it('drives for ten seconds without leaving the map or exploding', () => {
    const state = createWorld(42);

    for (let i = 0; i < 600; i++) updateTraffic(state, STEP);

    for (const car of state.traffic) {
      expect(Number.isFinite(car.x)).toBe(true);
      expect(Number.isFinite(car.y)).toBe(true);
      expect(car.speed).toBeGreaterThanOrEqual(0);
      expect(car.speed).toBeLessThanOrEqual(TRAFFIC.laneSpeedMajor * 1.3);
      expect(car.x).toBeGreaterThan(-10);
      expect(car.x).toBeLessThan(state.city.size + 10);
      expect(car.y).toBeGreaterThan(-10);
      expect(car.y).toBeLessThan(state.city.size + 10);
    }
  });

  it('brakes behind a slower car in the same lane (IDM)', () => {
    const state = createWorld(7);
    const [a, b] = state.traffic;
    if (!a || !b) throw new Error('traffic missing');

    const edge = state.city.lanes.edges[a.edge]!;
    a.s = Math.min(5, edge.length * 0.25);
    b.edge = a.edge;
    b.s = a.s + 8;
    b.speed = 0;
    a.speed = 14;

    for (let i = 0; i < 40; i++) updateTraffic(state, STEP);

    expect(a.speed).toBeLessThan(14);
  });

  it('recycles a car that fell far behind the player', () => {
    const state = createWorld(99);
    const car = state.traffic[0]!;

    car.x = state.player.x + 2000;
    car.y = state.player.y + 2000;
    car.speed = 5;
    updateTraffic(state, STEP);

    expect(Math.hypot(car.x - state.player.x, car.y - state.player.y)).toBeLessThan(500);
  });
});
