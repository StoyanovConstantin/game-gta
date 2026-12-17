import { describe, expect, it } from 'vitest';
import { InputManager } from './input';

describe('InputManager touch input', () => {
  it('merges analog wheel steering into the keyboard steer axis', () => {
    const input = new InputManager();
    input.setTouchSteer(0.5);
    expect(input.read().steer).toBeCloseTo(0.5);
    input.setTouchSteer(-0.75);
    expect(input.read().steer).toBeCloseTo(-0.75);
    input.setTouchSteer(-4);
    expect(input.read().steer).toBe(-1);
  });

  it('treats gas and reverse as opposite throttle pedals', () => {
    const input = new InputManager();
    input.setTouchGas(true);
    expect(input.read().throttle).toBe(1);

    input.setTouchReverse(true);
    expect(input.read().throttle).toBe(0);

    input.setTouchGas(false);
    expect(input.read().throttle).toBe(-1);

    input.setTouchReverse(false);
    expect(input.read().throttle).toBe(0);
  });

  it('holds nitro and handbrake while the buttons are down', () => {
    const input = new InputManager();
    input.setTouchNitro(true);
    input.setTouchBrake(true);
    const frame = input.read();
    expect(frame.nitro).toBe(true);
    expect(frame.handbrake).toBe(true);

    input.setTouchNitro(false);
    input.setTouchBrake(false);
    const released = input.read();
    expect(released.nitro).toBe(false);
    expect(released.handbrake).toBe(false);
  });

  it('lets the nitro button accelerate without the gas pedal', () => {
    const input = new InputManager();
    input.setTouchNitro(true);
    const frame = input.read();
    expect(frame.nitro).toBe(true);
    expect(frame.throttle).toBe(1);

    input.setTouchReverse(true);
    expect(input.read().throttle).toBe(-1);
    expect(input.read().nitro).toBe(true);
  });

  it('brake pedal combines the handbrake and reverse', () => {
    const input = new InputManager();
    input.setTouchBrake(true);
    input.setTouchReverse(true);
    const frame = input.read();
    expect(frame.handbrake).toBe(true);
    expect(frame.throttle).toBe(-1);
  });

  it('queues the throw once per press', () => {
    const input = new InputManager();
    input.queueThrow();
    expect(input.read().throwPackage).toBe(true);
    expect(input.read().throwPackage).toBe(false);
  });

  it('ignores touch input and edges while suspended', () => {
    const input = new InputManager();
    input.setSuspended(true);
    input.setTouchGas(true);
    input.setTouchSteer(1);
    input.queueThrow();
    input.queuePause();

    const frame = input.read();
    expect(frame.throttle).toBe(0);
    expect(frame.steer).toBe(0);
    expect(frame.throwPackage).toBe(false);
    expect(frame.pause).toBe(false);
  });
});
