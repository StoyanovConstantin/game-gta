import { describe, expect, it } from 'vitest';
import { collideWithWorld, obbToAabb, obbVsAabb, StaticGrid } from './collision';

const CAR_HALF_LENGTH = 2.3;
const CAR_HALF_WIDTH = 0.95;

describe('obbVsAabb', () => {
  const box = { minX: 10, minY: -5, maxX: 14, maxY: 5 };

  it('returns null for separated boxes', () => {
    expect(obbVsAabb({ x: 0, y: 0, halfLength: CAR_HALF_LENGTH, halfWidth: CAR_HALF_WIDTH, angle: 0 }, box)).toBeNull();
  });

  it('points the normal away from the static box', () => {
    const contact = obbVsAabb({ x: 8, y: 0, halfLength: CAR_HALF_LENGTH, halfWidth: CAR_HALF_WIDTH, angle: 0 }, box);
    expect(contact).not.toBeNull();
    expect(contact!.nx).toBeLessThan(0);
    expect(contact!.ny).toBeCloseTo(0, 5);
    expect(contact!.depth).toBeGreaterThan(0);
  });

  it('handles a rotated car', () => {
    const contact = obbVsAabb(
      { x: 8.5, y: 0, halfLength: CAR_HALF_LENGTH, halfWidth: CAR_HALF_WIDTH, angle: Math.PI / 4 },
      box,
    );
    expect(contact).not.toBeNull();
    expect(contact!.depth).toBeGreaterThan(0);
  });
});

describe('obbToAabb', () => {
  it('expands with rotation', () => {
    const axis = obbToAabb({ x: 0, y: 0, halfLength: 2, halfWidth: 1, angle: 0 });
    const diagonal = obbToAabb({ x: 0, y: 0, halfLength: 2, halfWidth: 1, angle: Math.PI / 4 });
    expect(axis.maxX - axis.minX).toBeCloseTo(4, 6);
    expect(diagonal.maxX - diagonal.minX).toBeCloseTo((2 + 1) * Math.SQRT2, 6);
  });
});

describe('collideWithWorld', () => {
  it('stops a car before a wall without tunnelling', () => {
    const grid = new StaticGrid(20);
    grid.insert({ id: 1, aabb: { minX: 20, minY: -20, maxX: 24, maxY: 20 } });

    const body = { x: 0, y: 0, angle: 0, vx: 32, vy: 0 };
    const dt = 1 / 60;
    let deepestOverlap = 0;

    for (let i = 0; i < 240; i++) {
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      collideWithWorld(body, CAR_HALF_LENGTH, CAR_HALF_WIDTH, grid);
      deepestOverlap = Math.max(deepestOverlap, body.x + CAR_HALF_LENGTH - 20);
    }

    // Never penetrates the wall by more than a hair.
    expect(deepestOverlap).toBeLessThan(0.03);
    // The car reached the wall and was pushed back by the bounce.
    expect(body.vx).toBeLessThanOrEqual(0);
  });

  it('keeps most forward speed on a glancing hit', () => {
    const grid = new StaticGrid(20);
    grid.insert({ id: 2, aabb: { minX: -50, minY: 5, maxX: 50, maxY: 10 } });

    const body = { x: 0, y: 4.6, angle: 0, vx: 20, vy: 1.5 };
    collideWithWorld(body, CAR_HALF_LENGTH, CAR_HALF_WIDTH, grid);

    expect(body.vx).toBeGreaterThan(12);
    expect(body.y).toBeLessThan(5);
  });

  it('reports the strongest impact with speed', () => {
    const grid = new StaticGrid(20);
    grid.insert({ id: 3, aabb: { minX: 3, minY: -5, maxX: 10, maxY: 5 } });

    const body = { x: 1.5, y: 0, angle: 0, vx: 18, vy: 0 };
    const impact = collideWithWorld(body, CAR_HALF_LENGTH, CAR_HALF_WIDTH, grid);

    expect(impact).not.toBeNull();
    expect(impact!.speed).toBeGreaterThan(10);
    expect(Number.isFinite(impact!.x)).toBe(true);
  });

  it('ignores empty space', () => {
    const grid = new StaticGrid(20);
    const body = { x: 0, y: 0, angle: 0, vx: 10, vy: 0 };
    expect(collideWithWorld(body, CAR_HALF_LENGTH, CAR_HALF_WIDTH, grid)).toBeNull();
    expect(body.vx).toBe(10);
  });
});
