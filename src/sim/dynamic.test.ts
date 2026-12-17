import { describe, expect, it } from 'vitest';
import { collideDynamic, obbVsObb, type DynamicBody } from './collision';

function body(overrides: Partial<DynamicBody>): DynamicBody {
  return {
    x: 0,
    y: 0,
    angle: 0,
    vx: 0,
    vy: 0,
    halfLength: 2,
    halfWidth: 1,
    mass: 1000,
    ...overrides,
  };
}

describe('obbVsObb', () => {
  it('separates boxes that do not touch', () => {
    const a = { x: 0, y: 0, halfLength: 2, halfWidth: 1, angle: 0 };
    const b = { x: 10, y: 0, halfLength: 2, halfWidth: 1, angle: 0 };
    expect(obbVsObb(a, b)).toBeNull();
  });

  it('points the normal from b to a', () => {
    const a = { x: 0, y: 0, halfLength: 2, halfWidth: 1, angle: 0 };
    const b = { x: 3, y: 0, halfLength: 2, halfWidth: 1, angle: 0 };
    const contact = obbVsObb(a, b);
    expect(contact).not.toBeNull();
    expect(contact!.nx).toBeLessThan(0);
    expect(contact!.ny).toBeCloseTo(0, 6);
    expect(contact!.depth).toBeGreaterThan(0);
  });

  it('works for rotated boxes', () => {
    const a = { x: 0, y: 0, halfLength: 2, halfWidth: 1, angle: Math.PI / 4 };
    const b = { x: 1.5, y: 0.5, halfLength: 2, halfWidth: 1, angle: -Math.PI / 5 };
    expect(obbVsObb(a, b)).not.toBeNull();
  });
});

describe('collideDynamic', () => {
  it('pushes two overlapping cars apart and reports the impact', () => {
    const a = body({ x: 0, y: 0, vx: 12 });
    const b = body({ x: 3, y: 0, mass: 1200 });

    const impact = collideDynamic(a, b);

    expect(impact).not.toBeNull();
    expect(impact!.speed).toBeGreaterThan(5);
    expect(a.x).toBeLessThan(0);
    expect(b.x).toBeGreaterThan(3);
    expect(a.vx).toBeLessThan(12);
    expect(b.vx).toBeGreaterThan(0);
  });

  it('ignores cars that are not touching', () => {
    const a = body({ x: 0, y: 0, vx: 12 });
    const b = body({ x: 20, y: 0 });
    expect(collideDynamic(a, b)).toBeNull();
  });

  it('conserves momentum direction for equal masses', () => {
    const a = body({ x: 0, y: 0, vx: 10 });
    const b = body({ x: 3, y: 0 });

    collideDynamic(a, b, 0.2, 0);

    expect(a.vx + b.vx).toBeGreaterThan(0);
    expect(b.vx).toBeGreaterThan(0);
  });
});
