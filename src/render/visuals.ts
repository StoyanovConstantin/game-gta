import Phaser from 'phaser';
import { VISUALS, type VisualDef, type VisualKey } from '../content/visuals';
import { COS_PITCH, HEIGHT_K, SIN_PITCH } from './projection';

export const DIRECTIONS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'] as const;
export type Direction8 = (typeof DIRECTIONS)[number];

/** Game angle 0 = east, positive = clockwise (south). */
export function directionFor(angle: number): Direction8 {
  const index = Math.round(angle / (Math.PI / 4));
  return DIRECTIONS[((index % 8) + 8) % 8]!;
}

export interface SpriteView {
  texture: string;
  /** Atlas frame; undefined for standalone images and generated placeholders. */
  frame?: string;
  originX: number;
  originY: number;
  /** Display width in world meters. */
  width: number;
  /** Display height in world meters (footprint depth + projected height). */
  height: number;
  /** Extra rotation for art whose base direction is not +X (east). */
  rotationOffset?: number;
}

const PLACEHOLDER_PREFIX = 'ph:';

/**
 * Single source of visual truth. Returns either a real atlas frame or a
 * procedural placeholder — callers never know the difference.
 */
function mixColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (
    (Math.round(ar + (br - ar) * t) << 16) |
    (Math.round(ag + (bg - ag) * t) << 8) |
    Math.round(ab + (bb - ab) * t)
  );
}

export type VisualVariant = 'night' | 'day';

export class VisualProvider {
  private readonly cache = new Map<string, SpriteView>();

  constructor(private readonly scene: Phaser.Scene) {}

  prepare(keys: readonly VisualKey[]): void {
    for (const key of keys) this.view(key);
  }

  view(key: VisualKey, dir?: Direction8, variant: VisualVariant = 'night'): SpriteView {
    const baseKey = dir ? `${key}@${dir}` : key;
    const cacheKey = variant === 'day' ? `${baseKey}#day` : baseKey;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const def: VisualDef = VISUALS[key];

    // Real art wins over the placeholder as soon as its texture is loaded.
    const real = def.real;
    let atlas = real?.atlas;
    if (variant === 'day' && real?.dayAtlas && this.scene.textures.exists(real.dayAtlas)) {
      atlas = real.dayAtlas;
    }

    if (real && atlas && this.scene.textures.exists(atlas)) {
      const texture = this.scene.textures.get(atlas);
      if (!real.frame || texture.has(real.frame)) {
        const view: SpriteView = {
          texture: atlas,
          frame: real.frame,
          originX: 0.5,
          // Buildings and props anchor at their footprint edge; flat sprites
          // (cars, FX) stay centred so rotation happens around the middle.
          originY: real.originY ?? (def.anchor === 'base' ? 1 : 0.5),
          width: real.width ?? def.size.w,
          height: real.height ?? def.size.d + def.size.h * HEIGHT_K,
          rotationOffset: real.rotation ?? 0,
        };
        this.cache.set(cacheKey, view);
        return view;
      }
    }

    const texture = PLACEHOLDER_PREFIX + cacheKey;
    if (!this.scene.textures.exists(texture)) {
      this.drawPlaceholder(texture, def);
    }

    const projectedDepth = def.size.d * SIN_PITCH;
    const projectedHeight = def.size.h * COS_PITCH;
    const total = Math.max(projectedDepth + projectedHeight, 1e-4);
    const originY = def.anchor === 'base' ? 1 : 1 - projectedDepth / (2 * total);

    const view: SpriteView = {
      texture,
      originX: 0.5,
      originY,
      width: def.size.w,
      height: def.size.d + def.size.h * HEIGHT_K,
    };
    this.cache.set(cacheKey, view);
    return view;
  }

  /**
   * Draws a placeholder in the same projection the real sprite will have:
   * the texture holds the pitched footprint and the wall above it. The engine
   * stretches it vertically later, exactly like a pre-rendered asset.
   */
  private drawPlaceholder(texture: string, def: VisualDef): void {
    const q = def.pxPerMeter;
    const width = Math.max(2, Math.round(def.size.w * q));
    const depth = Math.max(1, Math.round(def.size.d * SIN_PITCH * q));
    const height = Math.max(0, Math.round(def.size.h * COS_PITCH * q));
    const total = Math.max(2, depth + height);
    const { base, top, accent, style } = def.mock;

    const g = new Phaser.GameObjects.Graphics(this.scene);

    if (style === 'heart') {
      const cx = width / 2;
      const cy = total / 2;
      const r = Math.min(width, total) * 0.4;

      g.fillStyle(base, 0.16);
      g.fillCircle(cx, cy, r * 1.65);
      g.fillStyle(base, 1);
      g.fillCircle(cx - r * 0.44, cy - r * 0.18, r * 0.46);
      g.fillCircle(cx + r * 0.44, cy - r * 0.18, r * 0.46);
      g.fillTriangle(cx - r * 0.86, cy, cx + r * 0.86, cy, cx, cy + r * 0.82);
      g.fillStyle(top, 0.8);
      g.fillCircle(cx - r * 0.5, cy - r * 0.3, r * 0.16);
      g.generateTexture(texture, width, total);
      g.destroy();
      return;
    }

    if (style === 'star') {
      const cx = width / 2;
      const cy = total / 2;
      const outer = Math.min(width, total) * 0.42;
      const points: Phaser.Geom.Point[] = [];

      for (let i = 0; i < 10; i++) {
        const radius = i % 2 === 0 ? outer : outer * 0.44;
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        points.push(
          new Phaser.Geom.Point(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius),
        );
      }

      g.fillStyle(base, 0.16);
      g.fillCircle(cx, cy, outer * 1.6);
      g.fillStyle(base, 1);
      g.fillPoints(points, true);
      g.lineStyle(Math.max(1, q * 0.1), top, 0.95);
      g.strokePoints(points, true);
      g.generateTexture(texture, width, total);
      g.destroy();
      return;
    }

    if (style === 'nitro') {
      const cx = width / 2;
      const cy = total / 2;
      const s = Math.min(width, total) * 0.42;
      const bolt: Phaser.Geom.Point[] = [
        [0.06, -0.62],
        [0.48, -0.62],
        [0.2, -0.08],
        [0.56, -0.08],
        [0.02, 0.66],
        [0.26, 0.06],
        [-0.08, 0.06],
      ].map(([x, y]) => new Phaser.Geom.Point(cx + x! * s, cy + y! * s));

      g.fillStyle(base, 0.16);
      g.fillCircle(cx, cy, s * 1.7);
      g.fillStyle(top, 1);
      g.fillPoints(bolt, true);
      g.lineStyle(Math.max(1, q * 0.08), accent, 0.95);
      g.strokePoints(bolt, true);
      g.fillStyle(0xffffff, 0.75);
      g.fillCircle(cx - s * 0.08, cy - s * 0.22, Math.max(1, s * 0.12));
      g.generateTexture(texture, width, total);
      g.destroy();
      return;
    }

    if (style === 'orb') {
      const radius = Math.max(width, total) / 2;
      for (let i = 6; i >= 1; i--) {
        g.fillStyle(accent, 0.05 * i);
        g.fillCircle(radius, radius, (radius * i) / 6);
      }
      g.generateTexture(texture, Math.ceil(radius * 2), Math.ceil(radius * 2));
      g.destroy();
      return;
    }

    if (style === 'flat') {
      g.fillStyle(base, 1);
      g.fillRect(0, 0, width, total);
      g.fillStyle(top, 0.6);
      g.fillRect(0, 0, width, Math.max(2, total * 0.18));
      g.fillStyle(accent, 0.35);
      g.fillRect(width * 0.08, total * 0.5, width * 0.84, Math.max(1, total * 0.05));
      g.lineStyle(1, 0x000000, 0.3);
      g.strokeRect(0.5, 0.5, width - 1, total - 1);
      g.generateTexture(texture, width, total);
      g.destroy();
      return;
    }

    if (style === 'palm') {
      const cx = width / 2;
      const baseY = total - 1;
      const crownY = Math.max(Math.round(total * 0.24), Math.round(q * 1.2));
      const trunkWidth = Math.max(2, Math.round(q * 0.26));
      const trunkHeight = Math.max(2, baseY - crownY);

      // Slight taper + one bright edge reads as a lit trunk.
      g.fillStyle(base, 1);
      g.fillTriangle(cx - trunkWidth / 2, baseY, cx + trunkWidth / 2, baseY, cx, crownY);
      g.fillStyle(accent, 0.22);
      g.fillRect(
        Math.round(cx + trunkWidth * 0.12),
        crownY,
        Math.max(1, Math.round(trunkWidth * 0.3)),
        trunkHeight,
      );

      // Sand patch so the base does not end in a hard cut.
      g.fillStyle(base, 0.45);
      g.fillEllipse(cx, baseY, trunkWidth * 3.4, Math.max(2, q * 0.24));

      const leaf = Math.min(width * 0.6, trunkHeight * 0.92);
      const fronds = 11;
      const stroke = Math.max(3, Math.round(q * 0.46));

      // Thick radiating fronds survive the downscale to game size; thin
      // triangles turned into an unreadable tuft.
      for (let i = 0; i < fronds; i++) {
        const t = i / (fronds - 1);
        const angle = -Math.PI * 0.98 + t * Math.PI * 0.96;
        const ex = cx + Math.cos(angle) * leaf;
        const ey = crownY + Math.sin(angle) * leaf * 0.46;
        const color = i % 2 === 0 ? top : accent;
        g.lineStyle(stroke, color, 0.95);
        g.lineBetween(cx, crownY, ex, ey);
        g.fillStyle(color, 0.95);
        g.fillCircle(ex, ey, stroke * 0.42);
      }

      g.fillStyle(top, 1);
      g.fillCircle(cx, crownY, Math.max(2, trunkWidth * 0.95));
      g.generateTexture(texture, width, total);
      g.destroy();
      return;
    }

    if (style === 'pillar') {
      const trunkWidth = Math.max(2, Math.round(q * 0.45));
      const canopyHeight = Math.max(4, Math.round(height * 0.5));
      g.fillStyle(base, 1);
      g.fillRect(Math.round((width - trunkWidth) / 2), Math.round(height * 0.45), trunkWidth, Math.max(2, total - height * 0.45));
      g.fillStyle(top, 1);
      g.fillEllipse(width / 2, Math.max(canopyHeight * 0.6, height * 0.25), width, canopyHeight);
      g.fillStyle(accent, 0.5);
      g.fillEllipse(width / 2 - width * 0.12, Math.max(canopyHeight * 0.5, height * 0.2), width * 0.5, canopyHeight * 0.5);
      g.generateTexture(texture, width, total);
      g.destroy();
      return;
    }

    if (style === 'signal') {
      const poleWidth = Math.max(2, Math.round(q * 0.16));
      g.fillStyle(base, 1);
      g.fillRect(
        Math.round((width - poleWidth) / 2),
        depth,
        poleWidth,
        Math.max(2, total - depth),
      );

      const headWidth = Math.max(9, Math.round(q * 0.55));
      const headHeight = Math.max(16, Math.round(q * 1.05));
      const headX = Math.round((width - headWidth) / 2);
      const headY = Math.round(depth + height * 0.08);

      g.fillStyle(top, 1);
      g.fillRoundedRect(headX, headY, headWidth, headHeight, 2);
      g.lineStyle(1, 0x000000, 0.45);
      g.strokeRoundedRect(headX, headY, headWidth, headHeight, 2);

      const radius = Math.max(1.5, headWidth * 0.26);
      const lights = [accent, 0xffd9a0, 0x39ff88];
      lights.forEach((color, index) => {
        g.fillStyle(color, 0.95);
        g.fillCircle(width / 2, headY + headHeight * (0.22 + index * 0.28), radius);
      });

      g.generateTexture(texture, width, total);
      g.destroy();
      return;
    }

    if (style === 'stop') {
      const poleWidth = Math.max(2, Math.round(q * 0.16));
      const poleX = Math.round((width - poleWidth) / 2);
      const baseY = total - 2;
      const plateHeight = Math.max(2, Math.round(depth * 0.35));

      // Sign on a real pole: a narrow post from the footprint up to the
      // octagon, plus a small ground plate. Keeping the sign compact leaves
      // the lower half of the pole visible instead of hiding it.
      g.fillStyle(0x1b1b24, 1);
      g.fillEllipse(width / 2, baseY, poleWidth * 4.2, plateHeight);
      g.fillStyle(mixColor(base, 0xffffff, 0.18), 1);
      g.fillRect(poleX, depth, poleWidth, Math.max(2, total - depth));

      const signRadius = Math.max(6, Math.round(q * 0.44));
      const cx = width / 2;
      const cy = Math.max(signRadius + 1, Math.round(depth + height * 0.08));
      const points: Phaser.Geom.Point[] = [];
      for (let i = 0; i < 8; i++) {
        const angle = Math.PI / 8 + (i * Math.PI) / 4;
        points.push(
          new Phaser.Geom.Point(
            cx + Math.cos(angle) * signRadius,
            cy + Math.sin(angle) * signRadius,
          ),
        );
      }

      g.fillStyle(top, 1);
      g.fillPoints(points, true);
      g.lineStyle(Math.max(1, q * 0.08), accent, 0.95);
      g.strokePoints(points, true);
      g.generateTexture(texture, width, total);
      g.destroy();
      return;
    }

    // 'box': roof on top, south wall below it.
    const isBuilding = def.kind === 'building';
    const roofColor = isBuilding ? mixColor(base, top, 0.32) : top;
    const wallColor = isBuilding ? top : base;

    g.fillStyle(roofColor, 1);
    g.fillRect(0, 0, width, depth);

    if (isBuilding) {
      g.lineStyle(Math.max(1, q * 0.14), accent, 0.32);
      g.strokeRect(1, 1, width - 2, Math.max(2, depth - 2));
    }

    if (isBuilding && depth > 6) {
      // Roof tile grid.
      const step = Math.max(8, Math.round(q * 2));
      g.lineStyle(1, 0xffffff, 0.05);
      for (let x = step; x < width; x += step) g.lineBetween(x, 2, x, depth - 2);
      for (let y = step; y < depth; y += step) g.lineBetween(2, y, width - 2, y);

      // Rooftop units.
      g.fillStyle(mixColor(base, 0xffffff, 0.18), 0.55);
      g.fillRect(width * 0.1, depth * 0.16, width * 0.2, depth * 0.24);
      g.fillRect(width * 0.58, depth * 0.38, width * 0.16, depth * 0.2);
      g.lineStyle(2, 0x000000, 0.2);
      g.strokeRect(1, 1, width - 2, depth - 2);
    }

    if (height > 0) {
      g.fillStyle(wallColor, 1);
      g.fillRect(0, depth - 1, width, height + 1);

      const cols = Math.max(2, Math.round(width / (q * 3.2)));
      const rows = Math.max(1, Math.round(height / (q * 3.2)));
      g.fillStyle(accent, isBuilding ? 0.9 : 0.7);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          if ((row + col) % 3 === 0) continue;
          const cellW = width / cols;
          const cellH = height / rows;
          g.fillRect(
            Math.round(col * cellW + cellW * 0.24),
            Math.round(depth + row * cellH + cellH * 0.26),
            Math.max(1, Math.round(cellW * 0.48)),
            Math.max(1, Math.round(cellH * 0.34)),
          );
        }
      }

      g.fillStyle(accent, 1);
      g.fillRect(0, Math.round(depth + height * 0.72), width, Math.max(2, Math.round(q * 0.35)));
    }

    g.lineStyle(1, 0x000000, 0.35);
    g.strokeRect(0.5, 0.5, width - 1, total - 1);

    g.generateTexture(texture, width, total);
    g.destroy();
  }
}
