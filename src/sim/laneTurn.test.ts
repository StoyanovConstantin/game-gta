import { describe, expect, it } from 'vitest';
import { advanceLaneTurn, makeLaneTurn } from './laneTurn';

describe('lane turn arc', () => {
  it('moves through the intersection control point instead of snapping', () => {
    const turn = makeLaneTurn(0, 0, 0, 4, 4, Math.PI / 2, 7, 2, 16);

    const start = advanceLaneTurn(turn, 0);
    expect(start).toMatchObject({ x: 0, y: 0, done: false });

    const middle = advanceLaneTurn(turn, turn.duration / 2);
    expect(middle.x).toBeGreaterThan(0);
    expect(middle.y).toBeGreaterThan(0);
    expect(middle.x).toBeLessThan(4);
    expect(middle.y).toBeLessThanOrEqual(4);
    expect(middle.done).toBe(false);

    const end = advanceLaneTurn(turn, turn.duration);
    expect(end.x).toBeCloseTo(4, 6);
    expect(end.y).toBeCloseTo(4, 6);
    expect(end.angle).toBeCloseTo(Math.PI / 2, 6);
    expect(end.done).toBe(true);
  });
});
