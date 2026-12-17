import { describe, expect, it } from 'vitest';
import { RUN } from '../content/balance';
import { createWorld } from '../sim/world';
import { clearRunSession, getRunSession, reviveRun, startRunSession } from './runSession';

describe('run session', () => {
  it('revives the preserved world after a rewarded second chance', () => {
    const sim = createWorld(1337);
    sim.phase = 'busted';
    sim.timer = 0;
    sim.heat = 100;
    sim.stars = 3;
    sim.bustTimer = 3;
    sim.combo = 4;
    sim.player.hp = 0;
    sim.player.vx = 12;
    sim.player.vy = -3;
    sim.delivery.target = 7;
    sim.delivery.packages.push({
      id: 1,
      x: 0,
      y: 0,
      z: 3,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 1,
      target: 7,
      throwSpeed: 20,
    });

    const session = startRunSession(sim);
    session.bankedCash = 500;
    reviveRun(session);

    expect(sim.phase).toBe('running');
    expect(sim.player.hp).toBe(sim.spec.hp);
    expect(sim.player.vx).toBe(0);
    expect(sim.player.vy).toBe(0);
    expect(sim.timer).toBeGreaterThanOrEqual(RUN.reviveTime);
    expect(sim.heat).toBe(0);
    expect(sim.stars).toBe(0);
    expect(sim.bustTimer).toBe(0);
    expect(sim.police).toHaveLength(0);
    expect(sim.delivery.packages).toHaveLength(0);
    expect(sim.delivery.target).toBe(-1);
    expect(session.usedSecondChance).toBe(true);
    expect(session.bankedCash).toBe(500);
  });

  it('keeps one active session until it is cleared', () => {
    const sim = createWorld(7);
    const session = startRunSession(sim);

    expect(getRunSession()).toBe(session);
    clearRunSession();
    expect(getRunSession()).toBeNull();
  });
});
