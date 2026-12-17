import { describe, expect, it } from 'vitest';
import { PROP_BREAK } from '../content/balance';
import { updateDestructibleProps, type PropBreakEvent } from './props';
import { createWorld } from './world';

function aimAt(state: ReturnType<typeof createWorld>, x: number, y: number, speed = 14) {
  state.player.x = x;
  state.player.y = y + 2.5;
  state.player.angle = -Math.PI / 2;
  state.player.vx = 0;
  state.player.vy = -speed;
}

describe('destructible props', () => {
  it('smashes a bin, slows the car and reports the break', () => {
    const state = createWorld(1337);
    const bin = state.city.props.find((prop) => prop.key === 'prp.bin.a');
    expect(bin).toBeDefined();
    if (!bin) return;
    state.city.props = [bin];

    aimAt(state, bin.x, bin.y);
    const events: PropBreakEvent[] = [];
    updateDestructibleProps(state, events);

    expect(bin.broken).toBe(true);
    expect(events).toHaveLength(1);
    expect(events[0]?.key).toBe('prp.bin.a');
    expect(state.player.vy).toBeCloseTo(-14 * (PROP_BREAK['prp.bin.a']?.slow ?? 1), 5);
  });

  it('ignores decorative barriers', () => {
    const state = createWorld(1337);
    const barrier = state.city.props.find((prop) => prop.key === 'prp.barrier.a');
    expect(barrier).toBeDefined();
    if (!barrier) return;
    state.city.props = [barrier];

    aimAt(state, barrier.x, barrier.y);
    const events: PropBreakEvent[] = [];
    updateDestructibleProps(state, events);

    expect(barrier.broken).toBeUndefined();
    expect(events).toHaveLength(0);
  });

  it('does not break props at parking speed', () => {
    const state = createWorld(1337);
    const bin = state.city.props.find((prop) => prop.key === 'prp.bin.a');
    expect(bin).toBeDefined();
    if (!bin) return;
    state.city.props = [bin];

    aimAt(state, bin.x, bin.y, 1);
    const events: PropBreakEvent[] = [];
    updateDestructibleProps(state, events);

    expect(bin.broken).toBeUndefined();
    expect(events).toHaveLength(0);
  });
});
