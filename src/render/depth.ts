/** Render layers. Entity depth inside its layer is the world Y of its base. */
export const LAYER = {
  ground: -10_000,
  decal: -9_000,
  shadow: -8_000,
  /** Ground-level effects that must stay under every entity (smoke, nitro glow). */
  fxUnder: -7_000,
  entity: 0,
  fx: 6_000,
  ui: 20_000,
} as const;

export function depthFor(baseY: number, layer: number = LAYER.entity): number {
  return layer + baseY;
}
