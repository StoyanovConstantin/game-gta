import Phaser from 'phaser';
import { MAX_UPGRADE_LEVEL, MINIMAP } from '../content/balance';
import { districtDef } from '../content/districts';
import type { SimState } from '../sim/types';
import { LAYER } from './depth';

const WATER = 0x0a2b3a;
const SAND = 0x7a5c3a;
const VOID = 0x231d33;

/**
 * Local square-based city map around the player: blocks, water, active
 * balcony, police and pickups. Landmarks and street furniture are deliberately
 * omitted so the map stays readable at 90–130 px.
 */
export class Minimap {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly viewMeters: number;
  private x = 0;
  private y = 0;
  private size = 0;
  private scale = 1;

  constructor(scene: Phaser.Scene, upgradeLevel = 0) {
    this.g = scene.add.graphics().setDepth(LAYER.ui + 2);
    const level = Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.round(upgradeLevel)));
    this.viewMeters = MINIMAP.viewMeters * (1 + MINIMAP.perLevel * level);
  }

  layout(
    width: number,
    height: number,
    scale: number,
    compact: boolean,
    insetRight = 0,
    insetTop = 0,
  ): void {
    this.scale = scale;
    this.size = Math.round((compact ? 94 : 128) * scale);
    this.x = width - insetRight - 16 * scale - this.size;
    this.y =
      insetTop +
      Math.min((height - insetTop) * 0.32, 16 * scale + (compact ? 52 : 64) * scale);
  }

  get left(): number {
    return this.x;
  }

  get bottom(): number {
    return this.y + this.size;
  }

  render(state: SimState): void {
    const g = this.g;
    g.clear();
    if (this.size <= 0) return;

    const s = this.scale;
    const pad = Math.max(3, 3 * s);
    const inner = this.size - pad * 2;
    const x0 = this.x + pad;
    const y0 = this.y + pad;

    const view = Math.min(this.viewMeters, state.city.size);
    const half = view / 2;
    const left = Math.max(0, Math.min(state.city.size - view, state.player.x - half));
    const top = Math.max(0, Math.min(state.city.size - view, state.player.y - half));
    const right = left + view;
    const bottom = top + view;
    const k = inner / view;

    g.fillStyle(0x090512, 0.82);
    g.fillRoundedRect(this.x, this.y, this.size, this.size, Math.max(7, 9 * s));
    g.lineStyle(1, 0x00f0ff, 0.4);
    g.strokeRoundedRect(this.x, this.y, this.size, this.size, Math.max(7, 9 * s));

    g.fillStyle(VOID, 1);
    g.fillRect(x0, y0, inner, inner);

    const band = (fromY: number, toY: number, color: number, alpha: number): void => {
      const ya = y0 + (Math.max(fromY, top) - top) * k;
      const yb = y0 + (Math.min(toY, bottom) - top) * k;
      if (yb > ya) {
        g.fillStyle(color, alpha);
        g.fillRect(x0, ya, inner, yb - ya);
      }
    };

    band(state.city.beachY, state.city.waterY, SAND, 0.9);
    band(state.city.waterY, state.city.size, WATER, 0.95);

    for (const block of state.city.blocks) {
      if (block.x + block.w < left || block.x > right || block.y + block.h < top || block.y > bottom) {
        continue;
      }
      g.fillStyle(districtDef(block.district).palette.sidewalk, 0.92);
      const rx = x0 + (block.x - left) * k;
      const ry = y0 + (block.y - top) * k;
      const clippedX = Math.max(x0, rx);
      const clippedY = Math.max(y0, ry);
      const clippedW = Math.min(x0 + inner, rx + block.w * k) - clippedX;
      const clippedH = Math.min(y0 + inner, ry + block.h * k) - clippedY;
      if (clippedW > 0 && clippedH > 0) {
        g.fillRect(clippedX, clippedY, clippedW, clippedH);
      }
    }

    const dot = (x: number, y: number, color: number, radius: number): void => {
      if (x < left || x > right || y < top || y > bottom) return;
      g.fillStyle(color, 1);
      g.fillCircle(x0 + (x - left) * k, y0 + (y - top) * k, radius);
    };

    const glowDot = (x: number, y: number, color: number, radius: number, pulse = 1): void => {
      if (x < left || x > right || y < top || y > bottom) return;
      const px = x0 + (x - left) * k;
      const py = y0 + (y - top) * k;
      g.fillStyle(color, 0.1 * pulse);
      g.fillCircle(px, py, radius * 3.2);
      g.fillStyle(color, 0.22 * pulse);
      g.fillCircle(px, py, radius * 1.9);
      g.fillStyle(color, 1);
      g.fillCircle(px, py, radius);
    };

    const target = state.delivery.target >= 0 ? state.city.targets[state.delivery.target] : undefined;
    if (target) {
      const pulse = 0.6 + 0.4 * Math.sin(state.time * 4.5);
      glowDot(target.x, target.y, 0x39ff88, Math.max(2, 2.5 * s), pulse);
    }

    for (const pickup of state.pickups) {
      if (pickup.kind === 'heart') {
        dot(pickup.x, pickup.y, 0xff3b30, Math.max(1.5, 2 * s));
      } else if (pickup.kind === 'nitro') {
        glowDot(pickup.x, pickup.y, 0x77ffdd, Math.max(1.5, 2 * s), 0.9);
      } else {
        glowDot(pickup.x, pickup.y, 0xffd9a0, Math.max(1.5, 2 * s), 0.9);
      }
    }

    for (const cop of state.police) {
      // Standard blue, fast cyan, heavy red: the minimap shows which unit is close.
      const color = cop.kind === 'speed' ? 0x00f0ff : cop.kind === 'heavy' ? 0xff3b30 : 0x2a7bff;
      dot(cop.x, cop.y, color, Math.max(1.5, 2 * s));
    }

    const player = state.player;
    const px = x0 + (player.x - left) * k;
    const py = y0 + (player.y - top) * k;
    const radius = Math.max(3.5, 4.2 * s);
    const angle = player.angle;
    const tipX = px + Math.cos(angle) * radius;
    const tipY = py + Math.sin(angle) * radius;
    const leftX = px + Math.cos(angle + 2.5) * radius;
    const leftY = py + Math.sin(angle + 2.5) * radius;
    const rightX = px + Math.cos(angle - 2.5) * radius;
    const rightY = py + Math.sin(angle - 2.5) * radius;

    g.fillStyle(0xffd9a0, 1);
    g.fillTriangle(tipX, tipY, leftX, leftY, rightX, rightY);
    g.lineStyle(1, 0x12081f, 0.9);
    g.strokeTriangle(tipX, tipY, leftX, leftY, rightX, rightY);
  }

  clear(): void {
    this.g.clear();
  }
}
