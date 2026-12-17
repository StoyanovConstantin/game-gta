import Phaser from 'phaser';
import type { VisualKey } from '../content/visuals';

/** Local radius of the baked glow shape; scaled per FX item. */
const GLOW_RADIUS = 46;

/** Warm/cool halo per FX key. Unknown FX keys fall back to white. */
const FX_GLOW_COLORS: Partial<Record<VisualKey, number>> = {
  'fx.heart': 0xff2a85,
  'fx.nitro': 0x00f0ff,
  'fx.star': 0xffd9a0,
  'fx.package': 0xffb347,
  'fx.glow': 0x00f0ff,
};

function glowColor(key: VisualKey): number {
  return FX_GLOW_COLORS[key] ?? 0xffffff;
}

/**
 * Soft additive halo for in-world FX pickups. Concentric translucent discs
 * accumulate into a radial falloff — one Graphics object, no texture or shader.
 */
export function createFxGlow(scene: Phaser.Scene, key: VisualKey): Phaser.GameObjects.Graphics {
  const graphics = scene.add.graphics();
  graphics.setBlendMode(Phaser.BlendModes.ADD);

  const color = glowColor(key);
  const rings = 14;
  for (let i = 0; i < rings; i++) {
    graphics.fillStyle(color, 0.03);
    graphics.fillCircle(0, 0, GLOW_RADIUS * (1 - i / rings));
  }

  return graphics.setVisible(false);
}

/** Centres and pulses a glow on the FX item in screen space. */
export function syncFxGlow(
  glow: Phaser.GameObjects.Graphics,
  point: { x: number; y: number },
  zoom: number,
  worldSize: number,
  pulse: number,
  depth: number,
): Phaser.GameObjects.Graphics {
  const diameter = Math.max(1, worldSize * zoom);

  return glow
    .setPosition(point.x, point.y)
    .setScale(diameter / (GLOW_RADIUS * 2))
    .setDepth(depth)
    .setAlpha(0.5 + pulse * 0.25)
    .setVisible(true);
}
