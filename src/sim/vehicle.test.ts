import { describe, expect, it } from 'vitest';
import { createVehicle, updateVehicle, vehicleSpeed } from './vehicle';
import type { SimInput } from './types';

const idle: SimInput = { throttle: 0, steer: 0, handbrake: false, nitro: false, throwPackage: false };

function run(vehicle: ReturnType<typeof createVehicle>, input: SimInput, seconds: number): void {
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) updateVehicle(vehicle, input, dt);
}

describe('vehicle', () => {
  it('accelerates forward', () => {
    const car = createVehicle();
    run(car, { ...idle, throttle: 1 }, 2);
    expect(car.vx).toBeGreaterThan(10);
    expect(vehicleSpeed(car)).toBeGreaterThan(10);
  });

  it('reaches a plausible top speed', () => {
    const car = createVehicle();
    run(car, { ...idle, throttle: 1 }, 30);
    expect(vehicleSpeed(car)).toBeGreaterThan(30);
    expect(vehicleSpeed(car)).toBeLessThan(45);
  });

  it('brakes to a stop and reverses', () => {
    const car = createVehicle();
    run(car, { ...idle, throttle: 1 }, 3);
    run(car, { ...idle, throttle: -1 }, 3);
    expect(car.vx).toBeLessThan(0.5);
    run(car, { ...idle, throttle: -1 }, 4);
    expect(vehicleSpeed(car)).toBeLessThan(13);
  });

  it('turns right when steering right', () => {
    const car = createVehicle();
    run(car, { ...idle, throttle: 1 }, 2);
    const before = car.angle;
    run(car, { ...idle, throttle: 1, steer: 1 }, 1);
    expect(car.angle).toBeGreaterThan(before);
  });

  it('drifts further on the handbrake than with grip', () => {
    const grip = createVehicle();
    run(grip, { ...idle, throttle: 1 }, 3);
    run(grip, { ...idle, throttle: 1, steer: 1 }, 0.6);

    const drift = createVehicle();
    run(drift, { ...idle, throttle: 1 }, 3);
    run(drift, { ...idle, throttle: 1, steer: 1, handbrake: true }, 0.6);

    const gripAngle = Math.atan2(grip.vy, grip.vx);
    const driftAngle = Math.atan2(drift.vy, drift.vx);
    const gripSlip = Math.abs(gripAngle - grip.angle);
    const driftSlip = Math.abs(driftAngle - drift.angle);

    expect(driftSlip).toBeGreaterThan(gripSlip);
  });
});
