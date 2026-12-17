import { angleDelta } from '../core/math';
import type { LaneTurn } from './types';

/**
 * A cubic arc whose handles follow the incoming/outgoing lane directions.
 * The tangent therefore matches the car's heading at both ends — no snap turn.
 */
export function makeLaneTurn(
  fromX: number,
  fromY: number,
  fromAngle: number,
  toX: number,
  toY: number,
  toAngle: number,
  edge: number,
  s: number,
  speed: number,
): LaneTurn {
  const distance = Math.hypot(toX - fromX, toY - fromY);
  const angle = Math.abs(angleDelta(fromAngle, toAngle));
  const handle = Math.min(7, Math.max(2.2, distance * 0.45 + angle * 1.2));
  const duration = Math.max(
    0.35,
    Math.min(1.15, distance / Math.max(5, speed * 0.45) + angle * 0.2),
  );

  return {
    fromX,
    fromY,
    fromAngle,
    toX,
    toY,
    toAngle,
    control1X: fromX + Math.cos(fromAngle) * handle,
    control1Y: fromY + Math.sin(fromAngle) * handle,
    control2X: toX - Math.cos(toAngle) * handle,
    control2Y: toY - Math.sin(toAngle) * handle,
    edge,
    s,
    progress: 0,
    duration,
  };
}

export interface LaneTurnPoint {
  x: number;
  y: number;
  angle: number;
  done: boolean;
}

export function advanceLaneTurn(turn: LaneTurn, dt: number): LaneTurnPoint {
  turn.progress = Math.min(1, turn.progress + dt / turn.duration);
  const t = turn.progress;
  // Smoothstep avoids a velocity kink at both ends of the arc.
  const e = t * t * (3 - 2 * t);
  const u = 1 - e;
  const u2 = u * u;
  const e2 = e * e;
  const x =
    u2 * u * turn.fromX +
    3 * u2 * e * turn.control1X +
    3 * u * e2 * turn.control2X +
    e2 * e * turn.toX;
  const y =
    u2 * u * turn.fromY +
    3 * u2 * e * turn.control1Y +
    3 * u * e2 * turn.control2Y +
    e2 * e * turn.toY;
  const angle = turn.fromAngle + angleDelta(turn.fromAngle, turn.toAngle) * e;
  return { x, y, angle, done: t >= 1 };
}
