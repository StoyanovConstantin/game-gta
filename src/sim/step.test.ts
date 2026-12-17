import { describe, expect, it } from 'vitest';
import { POLICE, RUN, SCORING, WANTED } from '../content/balance';
import { createStepEvents, resetStepEvents, stepSim } from './step';
import type { PoliceCar, SimInput } from './types';
import { createWorld } from './world';

const IDLE: SimInput = { throttle: 0, steer: 0, handbrake: false, nitro: false, throwPackage: false };
const STEP = 1 / 60;

function fakeCop(x: number, y: number, angle = Math.PI): PoliceCar {
  return {
    id: 900,
    kind: 'standard',
    x,
    y,
    angle,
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

describe('run flow', () => {
  it('starts with the configured timer, traffic and a target', () => {
    const state = createWorld(1337);
    expect(state.timer).toBe(RUN.startTime);
    expect(state.traffic.length).toBeGreaterThan(0);
    expect(state.delivery.target).toBeGreaterThanOrEqual(0);
    expect(state.phase).toBe('running');
  });

  it('ends the run when the timer reaches zero', () => {
    const state = createWorld(1337);
    const events = createStepEvents();
    state.timer = 0.01;

    stepSim(state, IDLE, STEP, events);

    expect(state.phase).toBe('timeup');
    expect(state.timer).toBe(0);
    expect(events.runEnded).toBe('timeup');
  });

  it('ends the run when the car is wrecked', () => {
    const state = createWorld(1337);
    const events = createStepEvents();
    state.player.hp = 0;

    stepSim(state, IDLE, STEP, events);

    expect(state.phase).toBe('wrecked');
    expect(events.runEnded).toBe('wrecked');
  });

  it('raises wanted stars from heat and reports the change', () => {
    const state = createWorld(1337);
    const events = createStepEvents();

    state.heat = WANTED.thresholds[2];
    state.lastDeliveryAt = state.time;

    stepSim(state, IDLE, STEP, events);

    expect(state.stars).toBe(3);
    expect(state.stats.maxStars).toBe(3);
    expect(events.starsChanged).toBe(true);
  });

  it('pays ×0.25 on the second chained delivery and heals scaled by the streak', () => {
    const state = createWorld(1337);
    state.traffic = [];
    state.police = [];
    const target = state.city.targets[0]!;
    state.player.x = target.x;
    state.player.y = target.y + 7;
    state.player.angle = -Math.PI / 2;
    state.player.vx = 0;
    state.player.vy = 0;
    state.player.hp = 40;
    state.bonusTimer = 5;
    // The first delivery started the chain at ×0; the second one pays ×0.25.
    state.bonusMultiplier = SCORING.orderBonusStart;
    state.delivery.target = 0;
    state.delivery.cooldown = 0;
    state.delivery.nextTimer = 0;

    const events = createStepEvents();
    stepSim(state, { ...IDLE, throwPackage: true }, STEP, events);

    for (let i = 0; i < 180 && state.stats.deliveries === 0; i++) {
      resetStepEvents(events);
      stepSim(state, IDLE, STEP, events);
    }

    expect(state.stats.deliveries).toBe(1);
    expect(events.hits[0]?.heal).toBeGreaterThan(0);
    const expectedBonus = Math.round(SCORING.cashPerDelivery * SCORING.orderBonusStep);
    expect(events.hits[0]?.orderBonus).toBe(expectedBonus);
    expect(state.cash).toBe(SCORING.cashPerDelivery + expectedBonus);
    expect(state.player.hp).toBeGreaterThan(40);
    expect(state.bonusTimer).toBe(SCORING.orderBonusWindow);
    expect(state.bonusMultiplier).toBe(SCORING.orderBonusStep);
  });

  it('keeps Style Bonus outside the order multiplier', () => {
    const state = createWorld(1337);
    state.traffic = [];
    state.police = [];
    const target = state.city.targets[0]!;
    state.player.x = target.x;
    state.player.y = target.y + 7;
    state.player.angle = -Math.PI / 2;
    state.player.vx = 30;
    state.player.vy = 0;
    state.bonusTimer = 5;
    state.bonusMultiplier = SCORING.orderBonusStart;
    state.delivery.target = 0;
    state.delivery.cooldown = 0;
    state.delivery.nextTimer = 0;

    const events = createStepEvents();
    stepSim(state, { ...IDLE, throwPackage: true }, STEP, events);
    // The throw already captured the Style speed; stop the car for the flight.
    state.player.vx = 0;

    for (let i = 0; i < 180 && state.stats.deliveries === 0; i++) {
      resetStepEvents(events);
      stepSim(state, IDLE, STEP, events);
    }

    const hit = events.hits[0]!;
    expect(hit.style).toBe(true);
    expect(hit.multiplier).toBe(SCORING.orderBonusStep);
    expect(hit.orderBonus).toBe(Math.round(SCORING.cashPerDelivery * SCORING.orderBonusStep));
    expect(hit.earned).toBe(SCORING.cashPerDelivery);
    expect(hit.bonus).toBe(
      SCORING.cashPerDelivery * (SCORING.styleBonus - 1) + hit.orderBonus,
    );
    expect(hit.cash).toBe(hit.earned + hit.bonus);
  });

  it('caps the order bonus multiplier at ×1.5', () => {
    const state = createWorld(1337);
    state.traffic = [];
    state.police = [];
    const target = state.city.targets[0]!;
    state.player.x = target.x;
    state.player.y = target.y + 7;
    state.player.angle = -Math.PI / 2;
    state.player.vx = 0;
    state.player.vy = 0;
    state.bonusTimer = 5;
    state.bonusMultiplier = SCORING.orderBonusMax;
    state.delivery.target = 0;
    state.delivery.cooldown = 0;
    state.delivery.nextTimer = 0;

    const events = createStepEvents();
    stepSim(state, { ...IDLE, throwPackage: true }, STEP, events);

    for (let i = 0; i < 180 && state.stats.deliveries === 0; i++) {
      resetStepEvents(events);
      stepSim(state, IDLE, STEP, events);
    }

    expect(state.stats.deliveries).toBe(1);
    const expectedBonus = Math.round(SCORING.cashPerDelivery * SCORING.orderBonusMax);
    expect(events.hits[0]?.orderBonus).toBe(expectedBonus);
    expect(state.cash).toBe(SCORING.cashPerDelivery + expectedBonus);
    expect(state.bonusMultiplier).toBe(SCORING.orderBonusMax);
  });

  it('spends nitro while boosting and refills it afterwards', () => {
    const state = createWorld(1337);
    state.traffic = [];
    state.police = [];
    state.player.x = state.city.spawn.x;
    state.player.y = state.city.spawn.y;
    state.player.angle = 0;

    const events = createStepEvents();
    const boost = { ...IDLE, throttle: 1, nitro: true };
    stepSim(state, boost, STEP, events);

    expect(state.nitroActive).toBe(true);
    expect(state.nitro).toBeLessThan(1);

    for (let i = 0; i < 60; i++) stepSim(state, boost, STEP, events);
    expect(state.nitro).toBeLessThan(0.8);

    for (let i = 0; i < 150; i++) stepSim(state, IDLE, STEP, events);
    expect(state.nitroActive).toBe(false);
    expect(state.nitro).toBeGreaterThan(0.2);
  });

  it('does not pay an order bonus on the first delivery', () => {
    const state = createWorld(1337);
    state.traffic = [];
    state.police = [];
    const target = state.city.targets[0]!;
    state.player.x = target.x;
    state.player.y = target.y + 7;
    state.player.angle = -Math.PI / 2;
    state.player.vx = 0;
    state.player.vy = 0;
    state.delivery.target = 0;
    state.delivery.cooldown = 0;
    state.delivery.nextTimer = 0;

    const events = createStepEvents();
    stepSim(state, { ...IDLE, throwPackage: true }, STEP, events);
    for (let i = 0; i < 180 && state.stats.deliveries === 0; i++) {
      resetStepEvents(events);
      stepSim(state, IDLE, STEP, events);
    }

    expect(state.stats.deliveries).toBe(1);
    expect(events.hits[0]?.orderBonus).toBe(0);
    expect(state.bonusMultiplier).toBe(SCORING.orderBonusStart);
    expect(state.bonusTimer).toBe(SCORING.orderBonusWindow);
  });

  it('resets the order bonus multiplier when the window expires', () => {
    const state = createWorld(1337);
    state.traffic = [];
    state.police = [];
    state.bonusTimer = 0.01;
    state.bonusMultiplier = 2;

    stepSim(state, IDLE, STEP, createStepEvents());

    expect(state.bonusTimer).toBe(0);
    expect(state.bonusMultiplier).toBe(0);
  });

  it('applies head-on police damage and also stuns the cop', () => {
    const state = createWorld(1337);
    state.traffic = [];
    state.heat = WANTED.thresholds[0];
    state.stars = 1;
    state.player.x = state.city.spawn.x;
    state.player.y = state.city.spawn.y;
    state.player.angle = 0;
    state.player.vx = 20;
    state.player.vy = 0;
    state.player.hp = 100;
    state.police = [fakeCop(state.player.x + 4.5, state.player.y)];

    const events = createStepEvents();
    stepSim(state, IDLE, STEP, events);

    expect(events.carHit).toBe(true);
    expect(state.player.hp).toBeLessThan(100);
    expect(
      state.police[0]?.stun,
      JSON.stringify({ player: state.player, cop: state.police[0], heat: state.heat }),
    ).toBeGreaterThan(0);
    expect(state.heat).toBeGreaterThan(WANTED.thresholds[0]);
  });

  it('lets a heavy cruiser deal 20 % more damage than a standard one', () => {
    const hitHp = (kind: PoliceCar['kind']) => {
      const state = createWorld(1337);
      state.traffic = [];
      state.heat = WANTED.thresholds[4];
      state.stars = 5;
      state.player.x = state.city.spawn.x;
      state.player.y = state.city.spawn.y;
      state.player.angle = 0;
      state.player.vx = 20;
      state.player.vy = 0;
      state.player.hp = 100;
      const cop = fakeCop(state.player.x + 4.5, state.player.y);
      cop.kind = kind;
      state.police = [cop];

      stepSim(state, IDLE, STEP, createStepEvents());
      return state.player.hp;
    };

    const standard = hitHp('standard');
    const heavy = hitHp('heavy');
    expect(standard).toBeLessThan(100);
    expect(heavy).toBeLessThan(standard);
    expect(standard - heavy).toBeCloseTo((100 - standard) * 0.2, 5);
  });

  it('does not simulate after the run has ended', () => {
    const state = createWorld(1337);
    const events = createStepEvents();
    state.phase = 'busted';
    const time = state.time;

    resetStepEvents(events);
    stepSim(state, IDLE, STEP, events);

    expect(state.time).toBe(time);
    expect(events.runEnded).toBeNull();
  });
});
