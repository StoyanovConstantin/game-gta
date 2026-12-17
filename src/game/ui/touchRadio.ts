import Phaser from 'phaser';
import { LAYER } from '../../render/depth';

const SANS = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const WIDTH = 210;
const HEIGHT = 52;
const RADIUS = 12;

/**
 * Compact mobile radio: station number, station name and a "next" chevron.
 * The full chip panel is desktop-only; on a phone the pill cycles stations on
 * tap and shows the 10 s cooldown as a thin bar along the bottom edge.
 */
export class TouchRadio {
  static readonly WIDTH = WIDTH;
  static readonly HEIGHT = HEIGHT;

  private readonly container: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly badge: Phaser.GameObjects.Text;
  private readonly name: Phaser.GameObjects.Text;
  private readonly arrow: Phaser.GameObjects.Text;
  private readonly cooldownBar: Phaser.GameObjects.Graphics;
  private readonly zone: Phaser.GameObjects.Zone;

  private tint = 0x00f0ff;
  private cooldown = 0;
  private cooldownTotal = 1;

  constructor(scene: Phaser.Scene, onNext: () => void) {
    this.bg = scene.add.graphics();
    this.cooldownBar = scene.add.graphics();

    this.badge = scene.add
      .text(25, 26, '1', {
        fontFamily: MONO,
        fontSize: '17px',
        fontStyle: 'bold',
        color: '#9df7ff',
      })
      .setOrigin(0.5);

    this.name = scene.add
      .text(48, 26, '', {
        fontFamily: SANS,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#ffdcf0',
      })
      .setOrigin(0, 0.5);

    this.arrow = scene.add
      .text(WIDTH - 14, 25, '›', {
        fontFamily: MONO,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#9df7ff',
      })
      .setOrigin(1, 0.5);

    this.zone = scene.add.zone(0, 0, WIDTH, HEIGHT).setOrigin(0, 0).setInteractive();
    this.zone.on('pointerdown', onNext);

    this.container = scene.add
      .container(0, 0, [this.bg, this.cooldownBar, this.badge, this.name, this.arrow, this.zone])
      .setDepth(LAYER.ui + 5)
      .setSize(WIDTH, HEIGHT)
      .setVisible(false);

    this.draw();
  }

  layout(x: number, y: number, scale: number): void {
    this.container.setPosition(x, y);
    this.container.setScale(scale);
    this.container.setVisible(true);
  }

  setStation(station: number, tint: number, name: string): void {
    this.tint = tint;
    this.badge.setText(String(station));
    this.name.setText(name);
    this.draw();
  }

  setCooldown(remaining: number, total: number): void {
    this.cooldown = Math.max(0, remaining);
    this.cooldownTotal = Math.max(0.001, total);
    this.draw();
  }

  destroy(): void {
    this.container.destroy(true);
  }

  private draw(): void {
    const css = `#${this.tint.toString(16).padStart(6, '0')}`;
    const cooling = this.cooldown > 0;

    const bg = this.bg;
    bg.clear();
    bg.fillStyle(0x0a0512, 0.84);
    bg.fillRoundedRect(0, 0, WIDTH, HEIGHT, RADIUS);
    bg.lineStyle(1.5, this.tint, cooling ? 0.45 : 0.72);
    bg.strokeRoundedRect(0.5, 0.5, WIDTH - 1, HEIGHT - 1, RADIUS);

    // Station number badge.
    bg.fillStyle(this.tint, 0.16);
    bg.fillRoundedRect(10, 11, 30, 30, 8);
    bg.lineStyle(1.5, this.tint, cooling ? 0.6 : 0.9);
    bg.strokeRoundedRect(10, 11, 30, 30, 8);

    this.badge.setColor(css).setAlpha(cooling ? 0.75 : 1);
    this.name.setAlpha(cooling ? 0.72 : 1);
    this.arrow.setColor(css).setAlpha(cooling ? 0.3 : 0.95);

    const bar = this.cooldownBar;
    bar.clear();
    if (cooling) {
      const progress = 1 - this.cooldown / this.cooldownTotal;
      bar.fillStyle(0x05030a, 0.9);
      bar.fillRect(10, HEIGHT - 7, WIDTH - 20, 3);
      bar.fillStyle(this.tint, 1);
      bar.fillRect(10, HEIGHT - 7, Math.max(1, (WIDTH - 20) * progress), 3);
    }
  }
}
