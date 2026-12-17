import { WANTED } from '../content/balance';

/** 0..5 stars from the heat value (GDD §7). */
export function starsForHeat(heat: number): number {
  for (let i = WANTED.thresholds.length - 1; i >= 0; i--) {
    if (heat >= WANTED.thresholds[i]!) return i + 1;
  }
  return 0;
}

/** Drops the heat just below the threshold of the current wanted level. */
export function removeStar(heat: number): number {
  const stars = starsForHeat(heat);
  if (stars <= 0) return 0;
  // 3★ -> 2★, 2★ -> 1★, 1★ -> 0★.
  const target = stars >= 2 ? WANTED.thresholds[stars - 1]! - 0.01 : 0;
  return Math.max(0, Math.min(heat, target));
}

/**
 * Heat decays only when the player has not delivered for a while AND no cop is
 * close enough to keep the pursuit alive.
 */
export function coolDownHeat(
  heat: number,
  dt: number,
  secondsSinceDelivery: number,
  nearestPoliceDistance: number,
): number {
  if (secondsSinceDelivery < WANTED.decayDelay) return heat;
  if (nearestPoliceDistance < WANTED.decayCopDistance) return heat;
  return Math.max(0, heat - WANTED.decayPerSecond * dt);
}
