import { describe, expect, it } from 'vitest';
import { PICKUP, WANTED } from '../content/balance';
import { updatePickups, type PickupEvents } from './pickups';
import type { Pickup } from './types';
import { createWorld } from './world';

function emptyEvents(): PickupEvents {
  return { carHit: false, delivered: false, pickups: [], starResult: null };
}

function pickup(kind: Pickup['kind'], x: number, y: number, life = 10): Pickup {
  return { id: 1, kind, x, y, life, maxLife: life };
}

describe('pickups', () => {
  it('spawns a pickup on the road network away from the player', () => {
    const state = createWorld(7);
    state.pickupTimer = 0;
    state.stars = 2;

    updatePickups(state, 1 / 60, emptyEvents());

    expect(state.pickups).toHaveLength(1);
    const spawned = state.pickups[0]!;
    const distance = Math.hypot(spawned.x - state.player.x, spawned.y - state.player.y);
    expect(distance).toBeGreaterThanOrEqual(PICKUP.minDistance - 1);
    expect(distance).toBeLessThanOrEqual(PICKUP.maxDistance + 1);
  });

  it('heals from a heart but leaves it at full HP', () => {
    const state = createWorld(7);
    state.pickupTimer = 999;
    state.player.hp = 40;
    state.pickups.push(pickup('heart', state.player.x, state.player.y));

    const events = emptyEvents();
    updatePickups(state, 1 / 60, events);

    expect(state.player.hp).toBe(40 + Math.round(state.spec.hp * PICKUP.heartHeal));
    expect(events.pickups[0]?.kind).toBe('heart');
    expect(state.pickups).toHaveLength(0);

    state.player.hp = state.spec.hp;
    state.pickups.push(pickup('heart', state.player.x, state.player.y));
    updatePickups(state, 1 / 60, emptyEvents());
    expect(state.pickups).toHaveLength(1);
  });

  it('refills nitro from a canister but leaves it at a full tank', () => {
    const state = createWorld(7);
    state.pickupTimer = 999;
    state.nitro = 0.2;
    state.pickups.push(pickup('nitro', state.player.x, state.player.y));

    const events = emptyEvents();
    updatePickups(state, 1 / 60, events);

    expect(state.nitro).toBeCloseTo(0.2 + PICKUP.nitroRefill, 6);
    expect(events.pickups[0]?.kind).toBe('nitro');
    expect(events.pickups[0]?.nitro).toBeCloseTo(PICKUP.nitroRefill, 6);
    expect(state.pickups).toHaveLength(0);

    state.nitro = 1;
    state.pickups.push(pickup('nitro', state.player.x, state.player.y));
    updatePickups(state, 1 / 60, emptyEvents());
    expect(state.pickups).toHaveLength(1);
  });

  it('starts a clean-getaway star challenge and removes one star after the window', () => {
    const state = createWorld(7);
    state.pickupTimer = 999;
    state.heat = WANTED.thresholds[1] + 5;
    state.stars = 2;
    state.pickups.push(pickup('star', state.player.x, state.player.y));

    const started = emptyEvents();
    updatePickups(state, 1 / 60, started);
    expect(started.starResult).toBe('started');
    expect(state.starChallenge).not.toBeNull();

    const timer = state.starChallenge!.timer;
    const success = emptyEvents();
    updatePickups(state, timer + 0.01, success);

    expect(success.starResult).toBe('success');
    expect(state.heat).toBeLessThan(WANTED.thresholds[1]);
    expect(state.starChallenge).toBeNull();
  });

  it('fails the star challenge when the player hits a car', () => {
    const state = createWorld(7);
    state.pickupTimer = 999;
    state.stars = 1;
    state.heat = WANTED.thresholds[0] + 1;
    state.starChallenge = { timer: 12, duration: 12 };

    const events = emptyEvents();
    events.carHit = true;
    updatePickups(state, 1 / 60, events);

    expect(events.starResult).toBe('fail');
    expect(state.starChallenge).toBeNull();
  });

  it('keeps the star challenge alive after a delivery', () => {
    const state = createWorld(7);
    state.pickupTimer = 999;
    state.stars = 1;
    state.heat = WANTED.thresholds[0] + 1;
    state.starChallenge = { timer: 12, duration: 12 };

    const events = emptyEvents();
    events.delivered = true;
    updatePickups(state, 1 / 60, events);

    expect(events.starResult).toBeNull();
    expect(state.starChallenge).not.toBeNull();
  });

  it('expires uncollected pickups', () => {
    const state = createWorld(7);
    state.pickupTimer = 999;
    state.pickups.push(pickup('heart', state.player.x + 50, state.player.y, 0.01));

    updatePickups(state, 0.02, emptyEvents());
    expect(state.pickups).toHaveLength(0);
  });
});
