import type Phaser from 'phaser';
import { LAYER } from './depth';

/** Screen-space offset of a car shadow, in world metres (away from the light). */
export const CAR_SHADOW_OFFSET_X = 0.16;
export const CAR_SHADOW_OFFSET_Y = 0.26;

const SHADOW_TEXTURE = 'fx.carShadow';
const SHADOW_TEXTURE_SIZE = 128;
const SHADOW_COLOR = '8, 5, 16';

/**
 * Bakes the soft elliptical falloff once into a small canvas texture. The old
 * version stacked 18 translucent circles per car, which cost ~4.5 ms of fill
 * rate on this scene; one gradient quad looks the same and batches with the
 * other shadows.
 */
function ensureShadowTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(SHADOW_TEXTURE)) return;

  const texture = scene.textures.createCanvas(SHADOW_TEXTURE, SHADOW_TEXTURE_SIZE, SHADOW_TEXTURE_SIZE);
  if (!texture) return;

  const ctx = texture.getContext();
  const r = SHADOW_TEXTURE_SIZE / 2;
  // Linear falloff matches the accumulated alpha of the old ring stack.
  const gradient = ctx.createRadialGradient(r, r, 0, r, r, r);
  gradient.addColorStop(0, `rgba(${SHADOW_COLOR}, 0.68)`);
  gradient.addColorStop(0.25, `rgba(${SHADOW_COLOR}, 0.51)`);
  gradient.addColorStop(0.5, `rgba(${SHADOW_COLOR}, 0.34)`);
  gradient.addColorStop(0.75, `rgba(${SHADOW_COLOR}, 0.17)`);
  gradient.addColorStop(1, `rgba(${SHADOW_COLOR}, 0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, SHADOW_TEXTURE_SIZE, SHADOW_TEXTURE_SIZE);

  texture.refresh();
}

/** Shared soft shadow sprite; scaled per car by `syncCarShadow`. */
export function createCarShadow(scene: Phaser.Scene): Phaser.GameObjects.Image {
  ensureShadowTexture(scene);
  return scene.add
    .image(0, 0, SHADOW_TEXTURE)
    .setOrigin(0.5)
    .setVisible(false)
    .setDepth(LAYER.shadow);
}

/** Places/updates a car shadow in screen space. */
export function syncCarShadow(
  shadow: Phaser.GameObjects.Image,
  point: { x: number; y: number },
  view: { zoom: number },
  width: number,
  height: number,
  rotation: number,
): Phaser.GameObjects.Image {
  return shadow
    .setPosition(
      point.x + CAR_SHADOW_OFFSET_X * view.zoom,
      point.y + CAR_SHADOW_OFFSET_Y * view.zoom,
    )
    .setDisplaySize(width * 1.55 * view.zoom, height * 1.3 * view.zoom)
    .setRotation(rotation)
    .setDepth(LAYER.shadow)
    .setAlpha(1)
    .setVisible(true);
}
