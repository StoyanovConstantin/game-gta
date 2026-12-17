import { describe, expect, it } from 'vitest';
import { DELIVERY } from '../content/balance';
import { evaluateAim, nextTargetRange, throwRangeFor, updateDelivery } from './delivery';
import { createWorld } from './world';

const STEP = 1 / 60;

function placeAtTarget(index: number, distance: number, facing: number) {
  const state = createWorld(1337);
  const target = state.city.targets[index]!;

  state.player.x = target.x;
  state.player.y = target.y + distance;
  state.player.angle = facing;
  state.player.vx = 0;
  state.player.vy = 0;
  state.delivery.target = index;
  state.delivery.cooldown = 0;
  state.delivery.nextTimer = 0;

  return { state, target };
}

describe('delivery', () => {
  it('starts a run with a target in the city', () => {
    const state = createWorld(1337);
    expect(state.city.targets.length).toBeGreaterThan(20);
    expect(state.delivery.target).toBeGreaterThanOrEqual(0);
  });

  it('allows a throw whenever the balcony is in range, regardless of heading', () => {
    const { state, target } = placeAtTarget(0, 10, -Math.PI / 2);
    const aim = evaluateAim(state.city, state.player, state.delivery, state.throwSpec);
    expect(aim.aimed).toBe(true);
    expect(aim.distance).toBeCloseTo(Math.hypot(0, 10), 1);

    // A balcony behind the car is still throwable (M4 feedback).
    state.player.angle = Math.PI / 2;
    expect(evaluateAim(state.city, state.player, state.delivery, state.throwSpec).aimed).toBe(true);

    state.player.x = target.x + DELIVERY.throwRange + 10;
    state.player.y = target.y + 10;
    state.player.angle = Math.atan2(target.y - state.player.y, target.x - state.player.x);
    expect(evaluateAim(state.city, state.player, state.delivery, state.throwSpec).aimed).toBe(false);
  });

  it('throws backwards and still hits the balcony', () => {
    const { state, target } = placeAtTarget(0, 8, Math.PI / 2);

    const first = updateDelivery(state, true, STEP);
    expect(first.thrown).toBe(1);

    let hits = 0;
    for (let i = 0; i < 180 && hits === 0; i++) {
      hits += updateDelivery(state, false, STEP).hits.length;
    }
    expect(hits).toBe(1);
    expect(target.z).toBeGreaterThan(0);
  });

  it('throws a package that hits the balcony', () => {
    const { state, target } = placeAtTarget(0, 8, -Math.PI / 2);

    const first = updateDelivery(state, true, STEP);
    expect(first.thrown).toBe(1);
    expect(state.delivery.packages).toHaveLength(1);

    let hits = 0;
    for (let i = 0; i < 180 && hits === 0; i++) {
      hits += updateDelivery(state, false, STEP).hits.length;
    }

    expect(hits).toBe(1);
    expect(state.delivery.target).toBe(-1);
    expect(state.delivery.packages).toHaveLength(0);
    expect(target.z).toBeGreaterThan(0);
  });

  it('shortens the throw range with every delivery', () => {
    const state = createWorld(1337);
    const start = throwRangeFor(state);
    state.stats.deliveries = 10;
    const after = throwRangeFor(state);
    expect(after).toBeCloseTo(start - DELIVERY.rangeDecayPerDelivery * 10, 5);
    expect(after).toBeLessThan(start);

    state.stats.deliveries = 999;
    expect(throwRangeFor(state)).toBe(DELIVERY.rangeMin);
  });

  it('does not spend the cooldown when the target is out of range', () => {
    const { state } = placeAtTarget(0, DELIVERY.throwRange + 2, -Math.PI / 2);
    state.delivery.cooldown = 0;

    const result = updateDelivery(state, true, STEP);

    expect(result.blocked).toBe(true);
    expect(result.thrown).toBe(0);
    expect(state.delivery.cooldown).toBe(0);
  });

  it('moves the next balcony farther away with every delivery', () => {
    const start = nextTargetRange(0);
    const afterFive = nextTargetRange(5);
    const capped = nextTargetRange(999);

    expect(afterFive.min).toBe(start.min + 5 * DELIVERY.nextMinGrowth);
    expect(afterFive.max).toBe(start.max + 5 * DELIVERY.nextMaxGrowth);
    expect(capped.min).toBe(start.min + DELIVERY.nextGrowthCap);
    expect(capped.max).toBe(start.max + DELIVERY.nextGrowthCap);
  });

  it('picks a new target after the hit delay', () => {
    const { state } = placeAtTarget(0, 8, -Math.PI / 2);
    updateDelivery(state, true, STEP);

    for (let i = 0; i < 180 && state.delivery.target >= 0; i++) {
      updateDelivery(state, false, STEP);
    }
    expect(state.delivery.target).toBe(-1);

    for (let i = 0; i < 90; i++) updateDelivery(state, false, STEP);
    expect(state.delivery.target).toBeGreaterThanOrEqual(0);
  });
});
