/**
 * Crossfades for the sampled skid and siren layers.
 *
 * Skid: light tyre squeal (`small`) gives way to a heavy screech (`big`) as
 * the drift intensity grows. Siren: a distant wail (`far`) turns into the
 * close, urgent one (`close`) as the nearest cop approaches.
 *
 * Both use equal-power (cosine/sine) windows so the loudness stays constant
 * while two different recordings blend.
 */

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export interface SkidWeights {
  small: number;
  big: number;
}

export function skidWeights(intensity: number): SkidWeights {
  const level = clamp01(intensity);
  const blend = clamp01((level - 0.3) / 0.7);
  const angle = (blend * Math.PI) / 2;
  return { small: Math.cos(angle), big: Math.sin(angle) };
}

export interface SirenWeights {
  far: number;
  close: number;
}

export function sirenWeights(intensity: number): SirenWeights {
  const level = clamp01(intensity);
  const blend = clamp01((level - 0.15) / 0.85);
  const angle = (blend * Math.PI) / 2;
  return { far: Math.cos(angle), close: Math.sin(angle) };
}

/** Master level for the skid bus: louder the harder the car slides. */
export function skidLevel(intensity: number): number {
  return clamp01(intensity);
}

/** Master level for the siren bus: louder the closer the nearest cop. */
export function sirenLevel(intensity: number): number {
  return clamp01(intensity);
}
