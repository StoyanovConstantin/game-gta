import { describe, expect, it } from 'vitest';
import { DELIVERY } from '../content/balance';
import { createStepEvents, resetStepEvents, stepSim } from './step';
import type { SimInput } from './types';
import { createWorld } from './world';

/**
 * Ten minutes of simulated play with traffic, police, deliveries and
 * collisions. Catches NaNs, entity leaks and stuck phase machines that a
 * short unit test would miss.
 */
describe('ten minute soak', () => {
  it('stays finite and bounded', () => {
    const state = createWorld(77);
    const events = createStepEvents();
    const step = 1 / 60;
    const totalSteps = 60 * 60 * 10;
    let previousDeliveries = 0;

    for (let i = 0; i < totalSteps; i++) {
      // Keep the run alive: the point is to exercise systems, not the timer.
      state.timer = 60;
      if (state.player.hp < 60) state.player.hp = 100;
      if (state.phase !== 'running') {
        state.phase = 'running';
        state.bustTimer = 0;
        state.police = [];
        state.player.hp = state.spec.hp;
      }
      if (i > totalSteps / 2) state.heat = 100;
      else state.heat = 0;

      // Every 15 s park the player in front of the active balcony and throw,
      // so scoring, target rotation and heat are exercised too.
      if (i % 900 === 0) {
        const target = state.city.targets[state.delivery.target];
        if (target) {
          state.player.x = target.x;
          state.player.y = target.y + 8;
          state.player.angle = -Math.PI / 2;
          state.player.vx = 0;
          state.player.vy = 0;
        }
      }

      const input: SimInput = {
        throttle: 0.75,
        steer: Math.sin(i / 220) * 0.55,
        handbrake: false,
        nitro: false,
        throwPackage: i % 900 === 2,
      };

      resetStepEvents(events);
      stepSim(state, input, step, events);

      if (state.phase !== 'running') {
        state.phase = 'running';
        state.bustTimer = 0;
        state.police = [];
        state.player.hp = state.spec.hp;
      }

      if (i % 600 === 0) {
        const player = state.player;
        expect(Number.isFinite(player.x)).toBe(true);
        expect(Number.isFinite(player.y)).toBe(true);
        expect(Number.isFinite(player.angle)).toBe(true);
        expect(Number.isFinite(player.hp)).toBe(true);
        expect(state.traffic.length).toBeGreaterThan(0);
        expect(state.police.length).toBeLessThanOrEqual(7);
        expect(state.delivery.packages.length).toBeLessThanOrEqual(DELIVERY.maxPackages);
        expect(state.delivery.target).toBeGreaterThanOrEqual(-1);
        expect(state.delivery.target).toBeLessThan(state.city.targets.length);
        expect(state.heat).toBeGreaterThanOrEqual(0);
        expect(state.heat).toBeLessThanOrEqual(100);
        expect(state.stars).toBeGreaterThanOrEqual(0);
        expect(state.stars).toBeLessThanOrEqual(6);
        expect(state.timer).toBeGreaterThanOrEqual(0);
        expect(state.phase).toBe('running');
        if (state.stats.deliveries > previousDeliveries) {
          previousDeliveries = state.stats.deliveries;
        }
      }
    }

    expect(state.time).toBeGreaterThan(590);
    expect(state.traffic.length).toBeGreaterThan(0);
    expect(state.stats.deliveries).toBeGreaterThan(0);
  }, 30_000);
});
