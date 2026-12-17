import { CAR_BODY, PROP_BREAK, PROP_BREAK_MIN_SPEED } from '../content/balance';
import type { VisualKey } from '../content/visuals';
import { obbVsAabb } from './collision';
import type { SimState } from './types';

export interface PropBreakEvent {
  key: VisualKey;
  x: number;
  y: number;
  /** Speed of the car at the moment of the break. */
  speed: number;
}

const NEARBY = 40;

/**
 * Small street furniture is smashable. Props are decorative (no static
 * collider), so instead of blocking the car we detect overlap with the car's
 * oriented box, slow the car a little and report the break for FX/audio.
 */
export function updateDestructibleProps(state: SimState, events: PropBreakEvent[]): void {
  const player = state.player;
  const speed = Math.hypot(player.vx, player.vy);
  if (speed < PROP_BREAK_MIN_SPEED) return;

  const obb = {
    x: player.x,
    y: player.y,
    halfLength: CAR_BODY.halfLength,
    halfWidth: CAR_BODY.halfWidth,
    angle: player.angle,
  };

  for (const prop of state.city.props) {
    if (prop.broken) continue;

    const rule = PROP_BREAK[prop.key];
    if (!rule) continue;

    const dx = prop.x - player.x;
    const dy = prop.y - player.y;
    if (dx * dx + dy * dy > NEARBY) continue;

    const half = rule.hitHalf * (prop.scale ?? 1);
    const box = {
      minX: prop.x - half,
      minY: prop.y - half,
      maxX: prop.x + half,
      maxY: prop.y + half,
    };
    if (!obbVsAabb(obb, box)) continue;

    prop.broken = true;
    player.vx *= rule.slow;
    player.vy *= rule.slow;
    events.push({ key: prop.key, x: prop.x, y: prop.y, speed });
  }
}
