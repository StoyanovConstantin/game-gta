import Phaser from 'phaser';
import { LAYER } from './depth';

/**
 * Night lights are baked into small CanvasTextures once and drawn as additive
 * quads. Nothing is re-tessellated per frame: a pool is one textured quad, and
 * every pool of the same kind shares a texture and depth, so they batch into a
 * single draw call. Lights sit above contact shadows but below cars.
 */

const POOL_TEXTURE = 'fx.lightPool';
const HEADLIGHT_TEXTURE = 'fx.headlights';
const POOL_SIZE = 128;
const HEADLIGHT_WIDTH = 256;
const HEADLIGHT_HEIGHT = 128;

export const LIGHT_DEPTH = LAYER.shadow + 1;

function makePoolTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(POOL_TEXTURE)) return;

  const texture = scene.textures.createCanvas(POOL_TEXTURE, POOL_SIZE, POOL_SIZE);
  if (!texture) return;

  const ctx = texture.getContext();
  const r = POOL_SIZE / 2;
  const gradient = ctx.createRadialGradient(r, r, 0, r, r, r);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 0.66)');
  gradient.addColorStop(0.32, 'rgba(255, 255, 255, 0.4)');
  gradient.addColorStop(0.62, 'rgba(255, 255, 255, 0.16)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, POOL_SIZE, POOL_SIZE);

  texture.refresh();
}

function makeHeadlightTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(HEADLIGHT_TEXTURE)) return;

  const texture = scene.textures.createCanvas(HEADLIGHT_TEXTURE, HEADLIGHT_WIDTH, HEADLIGHT_HEIGHT);
  if (!texture) return;

  const ctx = texture.getContext();
  const W = HEADLIGHT_WIDTH;
  const H = HEADLIGHT_HEIGHT;

  // Soft elongated cone: several nested trapezoids fade the rim, while a
  // horizontal gradient makes the light die out with distance.
  const beamGradient = ctx.createLinearGradient(0, 0, W, 0);
  beamGradient.addColorStop(0, 'rgba(255, 240, 200, 0)');
  beamGradient.addColorStop(0.05, 'rgba(255, 236, 188, 0.55)');
  beamGradient.addColorStop(0.24, 'rgba(255, 230, 172, 0.75)');
  beamGradient.addColorStop(0.58, 'rgba(255, 219, 148, 0.36)');
  beamGradient.addColorStop(1, 'rgba(255, 205, 128, 0)');

  const beam = (
    nearY: number,
    farY: number,
    nearHalf: number,
    farHalf: number,
  ): void => {
    const layers = 4;
    ctx.fillStyle = beamGradient;
    for (let layer = layers - 1; layer >= 0; layer--) {
      const t = layer / (layers - 1);
      const nHalf = nearHalf * (1 + t * 0.75);
      const fHalf = farHalf * (1 + t * 0.75);
      ctx.globalAlpha = 0.17;
      ctx.beginPath();
      ctx.moveTo(0, nearY - nHalf);
      ctx.lineTo(0, nearY + nHalf);
      ctx.lineTo(W, farY + fHalf);
      ctx.lineTo(W, farY - fHalf);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  // Left and right beams fan out slightly; they merge into one wide pool far
  // ahead, which reads as a pair of headlights from above.
  beam(40, 36, 6, 32);
  beam(88, 92, 6, 32);

  // Bright hot spots where the beams hit the ground near the bumper.
  const spot = (cx: number, cy: number, rx: number, ry: number, alpha: number): void => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, `rgba(255, 246, 214, ${alpha})`);
    gradient.addColorStop(0.5, `rgba(255, 232, 178, ${alpha * 0.5})`);
    gradient.addColorStop(1, 'rgba(255, 214, 140, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  spot(54, 40, 24, 16, 0.34);
  spot(54, 88, 24, 16, 0.34);

  // A faint overall haze welds the two cones together.
  ctx.save();
  ctx.translate(W * 0.38, H * 0.5);
  ctx.scale(W * 0.52, H * 0.42);
  const haze = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  haze.addColorStop(0, 'rgba(255, 232, 182, 0.08)');
  haze.addColorStop(1, 'rgba(255, 214, 140, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();

  // Feather the texture border so clipped cone corners never show as lines.
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createLinearGradient(0, 0, 0, H);
  mask.addColorStop(0, 'rgba(0, 0, 0, 0)');
  mask.addColorStop(0.14, 'rgba(0, 0, 0, 1)');
  mask.addColorStop(0.86, 'rgba(0, 0, 0, 1)');
  mask.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';

  texture.refresh();
}

/** Soft circular pool for lamps and traffic lights; tinted per source. */
export function createLightPool(scene: Phaser.Scene, tint: number): Phaser.GameObjects.Image {
  makePoolTexture(scene);
  return scene.add
    .image(0, 0, POOL_TEXTURE)
    .setOrigin(0.5)
    .setTint(tint)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(LIGHT_DEPTH)
    .setVisible(false);
}

export function syncLightPool(
  light: Phaser.GameObjects.Image,
  point: { x: number; y: number },
  zoom: number,
  diameter: number,
  alpha: number,
): Phaser.GameObjects.Image {
  return light
    .setPosition(point.x, point.y)
    .setDisplaySize(diameter * zoom, diameter * zoom)
    .setAlpha(alpha)
    .setVisible(true);
}

/**
 * One quad with both headlight pools; the texture points east so the image can
 * rotate directly with the car angle.
 */
export function createHeadlights(scene: Phaser.Scene): Phaser.GameObjects.Image {
  makeHeadlightTexture(scene);
  return scene.add
    .image(0, 0, HEADLIGHT_TEXTURE)
    .setOrigin(0.5)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(LIGHT_DEPTH)
    .setVisible(false);
}

export function syncHeadlights(
  light: Phaser.GameObjects.Image,
  point: { x: number; y: number },
  zoom: number,
  carLength: number,
  carWidth: number,
  angle: number,
  alpha: number,
): Phaser.GameObjects.Image {
  return light
    .setPosition(point.x, point.y)
    .setDisplaySize(carLength * 1.75 * zoom, carWidth * 1.8 * zoom)
    .setRotation(angle)
    .setAlpha(alpha)
    .setVisible(true);
}
