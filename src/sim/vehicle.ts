import { normalizeAngle } from '../core/math';
import { PLAYER_VEHICLE, type VehicleSpec } from '../content/balance';
import type { SimInput, VehicleState } from './types';

export type { VehicleSpec };

export function createVehicle(
  x = 0,
  y = 0,
  angle = 0,
  hp: number = PLAYER_VEHICLE.hp,
): VehicleState {
  return { x, y, angle, vx: 0, vy: 0, hp };
}

export function vehicleSpeed(vehicle: VehicleState): number {
  return Math.hypot(vehicle.vx, vehicle.vy);
}

/**
 * Arcade car model (docs/TECH.md §6.2).
 *
 * World velocity is kept in world space. Each step we decompose it onto the
 * car axes, apply engine/brake/lateral grip, rebuild the velocity with the
 * *current* heading and only then rotate the car. That ordering is what makes
 * the car drift: the velocity vector keeps its direction while the body turns,
 * and low lateral grip (handbrake) damps that slip slowly.
 */
export function updateVehicle(
  vehicle: VehicleState,
  input: SimInput,
  dt: number,
  spec: VehicleSpec = PLAYER_VEHICLE,
  speedScale = 1,
  accelScale = 1,
): void {
  const cos = Math.cos(vehicle.angle);
  const sin = Math.sin(vehicle.angle);

  let vF = vehicle.vx * cos + vehicle.vy * sin;
  let vL = -vehicle.vx * sin + vehicle.vy * cos;

  const throttle = Math.max(-1, Math.min(1, input.throttle));
  let engine = 0;
  if (throttle > 0.01) {
    engine = throttle * spec.accel * accelScale;
  } else if (throttle < -0.01) {
    // Brake while moving forward, reverse once nearly stopped.
    engine = vF > 0.5 ? throttle * spec.brake : throttle * spec.reverseAccel;
  }

  vF += (engine - spec.drag * vF * Math.abs(vF) - spec.roll * vF) * dt;
  const maxForward = spec.maxSpeed * speedScale;
  if (vF > maxForward) vF = maxForward;
  if (vF < -spec.reverseMax) vF = -spec.reverseMax;

  if (input.handbrake) {
    vF *= Math.exp(-1.1 * dt);
  }

  const grip = spec.latGrip * (input.handbrake ? 0.25 : 1);
  vL *= Math.exp(-grip * dt);

  const speedAbs = Math.abs(vF);
  const steerLimit = spec.maxSteer + (spec.maxSteerFast - spec.maxSteer) * Math.min(1, speedAbs / spec.maxSpeed);
  const steer = Math.max(-1, Math.min(1, input.steer)) * steerLimit;
  const yawRate = (vF / spec.wheelbase) * Math.tan(steer);

  vehicle.vx = vF * cos - vL * sin;
  vehicle.vy = vF * sin + vL * cos;
  vehicle.angle = normalizeAngle(vehicle.angle + yawRate * dt);

  vehicle.x += vehicle.vx * dt;
  vehicle.y += vehicle.vy * dt;

  vehicle.hp = Math.max(0, vehicle.hp);
}
