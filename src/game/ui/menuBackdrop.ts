import Phaser from 'phaser';
import {
  MENU_CYCLE_SECONDS,
  MENU_START_PHASE,
  sampleMenuSky,
  type MenuSkyPalette,
} from '../../content/menuSky';
import { Rng } from '../../core/rng';

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const WINDOW_COLORS = [0xff2a85, 0x00f0ff, 0xff7b00, 0xffd9a0, 0x39ff88] as const;
const SIGN_LABELS = ['NEON', 'HOTEL', '24H', 'ARCADE', 'CLUB', 'DRIVE'] as const;

interface WindowLight {
  x: number;
  y: number;
  w: number;
  h: number;
  color: number;
  alpha: number;
  phase: number;
  speed: number;
}

interface NeonSign {
  text: Phaser.GameObjects.Text;
  baseAlpha: number;
  phase: number;
  speed: number;
}

interface CityLayer {
  container: Phaser.GameObjects.Container;
  neon: Phaser.GameObjects.Graphics;
  windows: WindowLight[];
  signs: NeonSign[];
  factor: number;
  drift: number;
  phase: number;
}

interface LayerConfig {
  depth: number;
  seed: number;
  factor: number;
  drift: number;
  color: number;
  accent: number;
  minHeight: number;
  maxHeight: number;
  minWidth: number;
  maxWidth: number;
  spacing: number;
  cellWidth: number;
  cellHeight: number;
  windowWidth: number;
  windowHeight: number;
  litChance: number;
  signChance: number;
  signSize: number;
}

/**
 * Animated synthwave menu backdrop: sunset sky, striped sun, perspective grid
 * and three parallax skyline layers with twinkling neon windows and signs.
 * Purely decorative; the menu UI stays above it.
 */
export class MenuBackdrop {
  private readonly sky: Phaser.GameObjects.Graphics;
  private readonly stars: Phaser.GameObjects.Graphics;
  private readonly sun: Phaser.GameObjects.Graphics;
  private readonly moon: Phaser.GameObjects.Graphics;
  private readonly grid: Phaser.GameObjects.Graphics;
  private layers: CityLayer[] = [];

  private width = 0;
  private height = 0;
  private horizon = 0;
  private pointer = 0;
  private pointerTarget = 0;
  private phase: number;
  private skySample: MenuSkyPalette;
  private readonly signLabels: string[] = [...SIGN_LABELS];

  constructor(private readonly scene: Phaser.Scene) {
    const tod = new URLSearchParams(window.location.search).get('tod');
    this.phase = tod === 'day' ? 0 : tod === 'night' ? 0.5 : MENU_START_PHASE;
    this.skySample = sampleMenuSky(this.phase);

    this.sky = scene.add.graphics().setDepth(-100);
    this.stars = scene.add.graphics().setDepth(-96);
    this.sun = scene.add.graphics().setDepth(-92);
    this.moon = scene.add.graphics().setDepth(-91);
    this.grid = scene.add.graphics().setDepth(-88);
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove);
  }

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (this.width <= 0) return;
    this.pointerTarget = Phaser.Math.Clamp(pointer.x / this.width - 0.5, -0.5, 0.5);
  };

  layout(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    if (width === this.width && height === this.height) return;

    this.width = width;
    this.height = height;
    this.horizon = Math.round(height * 0.64);

    this.drawSky();
    this.drawStars();
    this.drawSun();
    this.drawMoon();
    this.drawGrid(0);

    for (const layer of this.layers) layer.container.destroy(true);
    this.layers = [];

    const h = height;
    const w = width;

    this.layers.push(
      this.buildLayer({
        depth: -80,
        seed: 4101,
        factor: 0.28,
        drift: 8,
        color: 0x241638,
        accent: 0xff7b00,
        minHeight: h * 0.07,
        maxHeight: h * 0.18,
        minWidth: w * 0.028,
        maxWidth: w * 0.06,
        spacing: w * 0.008,
        cellWidth: 8,
        cellHeight: 9,
        windowWidth: 3,
        windowHeight: 4,
        litChance: 0.38,
        signChance: 0.07,
        signSize: 10,
      }),
      this.buildLayer({
        depth: -72,
        seed: 7202,
        factor: 0.58,
        drift: 12,
        color: 0x160c24,
        accent: 0xff2a85,
        minHeight: h * 0.1,
        maxHeight: h * 0.27,
        minWidth: w * 0.04,
        maxWidth: w * 0.085,
        spacing: w * 0.012,
        cellWidth: 11,
        cellHeight: 12,
        windowWidth: 4,
        windowHeight: 6,
        litChance: 0.48,
        signChance: 0.16,
        signSize: 14,
      }),
      this.buildLayer({
        depth: -64,
        seed: 9303,
        factor: 1,
        drift: 18,
        color: 0x0a0512,
        accent: 0x00f0ff,
        minHeight: h * 0.08,
        maxHeight: h * 0.24,
        minWidth: w * 0.055,
        maxWidth: w * 0.12,
        spacing: w * 0.018,
        cellWidth: 14,
        cellHeight: 15,
        windowWidth: 5,
        windowHeight: 7,
        litChance: 0.42,
        signChance: 0.22,
        signSize: 17,
      }),
    );

    this.layers.forEach((layer) => this.updateLayer(layer, 0, this.skySample.neon));
  }

  update(time: number, delta: number): void {
    if (this.width <= 0) return;

    this.phase = (this.phase + Math.min(delta, 100) / 1000 / MENU_CYCLE_SECONDS) % 1;
    this.skySample = sampleMenuSky(this.phase);

    this.pointer += (this.pointerTarget - this.pointer) * Math.min(1, delta * 0.004);

    this.drawSky();
    for (const layer of this.layers) this.updateLayer(layer, time, this.skySample.neon);

    this.sun.setScale(1 + Math.sin(time * 0.00035) * 0.018);
    this.drawSun();
    this.drawMoon();
    this.stars.setAlpha(
      (0.12 + 0.88 * this.skySample.night) * (0.75 + 0.25 * Math.sin(time * 0.00045)),
    );
    this.drawGrid(time);
  }

  private updateLayer(layer: CityLayer, time: number, neonFactor: number): void {
    layer.container.x =
      this.pointer * 44 * layer.factor +
      Math.sin(time * 0.00018 + layer.phase) * layer.drift;

    const neon = layer.neon;
    neon.clear();
    for (const window of layer.windows) {
      const pulse = 0.66 + 0.34 * Math.sin(time * 0.0018 * window.speed + window.phase);
      neon.fillStyle(window.color, window.alpha * pulse * neonFactor);
      neon.fillRect(window.x, window.y, window.w, window.h);
    }

    for (const sign of layer.signs) {
      const flicker = 0.78 + 0.22 * Math.sin(time * 0.0022 * sign.speed + sign.phase);
      sign.text.setAlpha(sign.baseAlpha * flicker * neonFactor);
    }
  }

  private drawSky(): void {
    const g = this.sky;
    const s = this.skySample;
    g.clear();
    g.fillGradientStyle(s.topLeft, s.topRight, s.bottomLeft, s.bottomRight, 1);
    g.fillRect(0, 0, this.width, this.horizon);
    g.fillStyle(s.band, s.bandAlpha);
    g.fillRect(0, this.horizon * 0.72, this.width, this.horizon * 0.28);
    g.fillStyle(s.horizon, s.horizonAlpha);
    g.fillRect(0, this.horizon - this.height * 0.1, this.width, this.height * 0.1);
  }

  private drawStars(): void {
    const g = this.stars;
    const rng = new Rng(5150);
    g.clear();
    const count = Math.max(35, Math.round(this.width / 22));
    for (let i = 0; i < count; i++) {
      const x = rng.float(0, this.width);
      const y = rng.float(0, this.horizon * 0.62);
      const radius = rng.float(0.5, 1.6);
      const color = rng.float(0, 1) < 0.7 ? 0xffe9f5 : rng.float(0, 1) < 0.5 ? 0x9df7ff : 0xffb3e0;
      g.fillStyle(color, rng.float(0.2, 0.8));
      g.fillCircle(x, y, radius);
    }
  }

  private drawSun(): void {
    const g = this.sun;
    const s = this.skySample;
    g.clear();

    if (s.sunAlpha <= 0.01) {
      g.setVisible(false);
      return;
    }
    g.setVisible(true);

    const radius = this.height * 0.125;
    for (let i = 8; i >= 1; i--) {
      g.fillStyle(s.sun, 0.01 + (8 - i) * 0.004);
      g.fillCircle(0, 0, radius * (1 + i * 0.16));
    }
    g.fillStyle(s.sunCore, 0.16);
    g.fillCircle(0, 0, radius * 1.12);
    g.fillStyle(s.sun, 1);
    g.fillCircle(0, 0, radius);
    g.fillStyle(s.sunCore, 0.9);
    g.fillCircle(0, 0, radius * 0.82);

    g.setPosition(
      this.width * s.sunX,
      this.horizon - this.height * 0.015 - s.sunLift * this.height * 0.26,
    );
    g.setAlpha(s.sunAlpha);
  }

  private drawMoon(): void {
    const g = this.moon;
    const s = this.skySample;
    g.clear();

    if (s.moonAlpha <= 0.01) {
      g.setVisible(false);
      return;
    }
    g.setVisible(true);

    const r = this.height * 0.055;
    for (let i = 6; i >= 1; i--) {
      g.fillStyle(s.moon, 0.012 + (6 - i) * 0.006);
      g.fillCircle(0, 0, r * (1 + i * 0.32));
    }
    g.fillStyle(s.moon, 0.92);
    g.fillCircle(0, 0, r);
    g.fillStyle(0xf7fbff, 0.9);
    g.fillCircle(0, 0, r * 0.78);

    // A few soft craters so it does not read as a flat disc.
    g.fillStyle(0x9fb6e8, 0.32);
    g.fillCircle(-r * 0.3, -r * 0.16, r * 0.17);
    g.fillCircle(r * 0.32, r * 0.2, r * 0.12);
    g.fillCircle(r * 0.06, -r * 0.46, r * 0.09);

    g.setPosition(this.width * 0.7, this.horizon - this.height * 0.32);
    g.setAlpha(s.moonAlpha);
  }

  private drawGrid(time: number): void {
    const g = this.grid;
    const { width, height, horizon } = this;
    const s = this.skySample;
    const span = Math.max(1, height - horizon);
    const gridAlpha = s.grid;

    g.clear();
    g.fillStyle(s.ground, 1);
    g.fillRect(0, horizon, width, span);

    g.fillStyle(0xff2a85, 0.08 * gridAlpha);
    g.fillRect(0, horizon, width, 2);
    g.lineStyle(1, 0x00f0ff, 0.28 * gridAlpha);
    g.lineBetween(0, horizon + 5, width, horizon + 5);

    // Perspective lines converging on a point just above the horizon.
    const vanishX = width * 0.5;
    for (let i = -9; i <= 9; i++) {
      const bottomX = vanishX + i * (width / 7);
      const topX = vanishX + i * (width / 62);
      g.lineStyle(1, i % 2 === 0 ? 0xff2a85 : 0x00f0ff, 0.08 * gridAlpha);
      g.lineBetween(topX, horizon, bottomX, height);
    }

    // Scrolling horizontal lines: dense near the horizon, sparse near the player.
    const phase = (time * 0.000035) % 1;
    for (let i = 0; i < 13; i++) {
      const t = (i / 13 + phase) % 1;
      const y = horizon + span * t * t;
      g.lineStyle(1, 0xff2a85, (0.05 + t * 0.14) * gridAlpha);
      g.lineBetween(0, y, width, y);
    }
  }

  private buildLayer(config: LayerConfig): CityLayer {
    const container = this.scene.add.container(0, 0).setDepth(config.depth);
    const base = this.scene.add.graphics();
    const neon = this.scene.add.graphics();
    container.add([base, neon]);

    const rng = new Rng(config.seed);
    const windows: WindowLight[] = [];
    const signs: NeonSign[] = [];

    const margin = this.width * 0.28;
    let x = -margin;
    let buildingIndex = 0;

    while (x < this.width + margin) {
      const bw = rng.float(config.minWidth, config.maxWidth);
      const bh = rng.float(config.minHeight, config.maxHeight);
      const top = this.horizon - bh;

      base.fillStyle(config.color, 1);
      base.fillRect(x, top, bw, bh);
      base.fillStyle(config.accent, 0.18);
      base.fillRect(x, top, bw, Math.max(1, this.height * 0.002));

      // Antenna / roof accent on some buildings.
      if (rng.float(0, 1) > 0.72) {
        const ax = x + bw * rng.float(0.2, 0.8);
        base.fillStyle(config.color, 1);
        base.fillRect(ax, top - this.height * 0.035, Math.max(1, this.width * 0.0015), this.height * 0.035);
        base.fillStyle(config.accent, 0.5);
        base.fillCircle(ax, top - this.height * 0.035, Math.max(1, this.width * 0.0015));
      }

      const cols = Math.max(2, Math.floor((bw - 10) / config.cellWidth));
      const rows = Math.max(1, Math.floor((bh - 12) / config.cellHeight));
      const stepX = (bw - 10) / cols;
      const stepY = (bh - 12) / rows;

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const wx = x + 5 + col * stepX;
          const wy = top + 8 + row * stepY;

          if (rng.float(0, 1) > config.litChance) {
            base.fillStyle(0xffffff, 0.045);
            base.fillRect(wx, wy, config.windowWidth, config.windowHeight);
            continue;
          }

          windows.push({
            x: wx,
            y: wy,
            w: config.windowWidth,
            h: config.windowHeight,
            color: WINDOW_COLORS[Math.floor(rng.float(0, WINDOW_COLORS.length))]!,
            alpha: rng.float(0.25, 0.85),
            phase: rng.float(0, Math.PI * 2),
            speed: rng.float(0.45, 1.7),
          });
        }
      }

      if (rng.float(0, 1) < config.signChance && bh > config.maxHeight * 0.55) {
        const label = this.signLabels[buildingIndex % this.signLabels.length]!;
        const tint = WINDOW_COLORS[Math.floor(rng.float(0, WINDOW_COLORS.length))]!;
        const css = `#${tint.toString(16).padStart(6, '0')}`;
        const sign = this.scene.add
          .text(x + bw * 0.5, top + bh * 0.16, label, {
            fontFamily: MONO,
            fontSize: `${config.signSize}px`,
            fontStyle: 'bold',
            color: css,
          })
          .setOrigin(0.5, 0);
        sign.setShadow(0, 0, css, config.signSize * 0.8, true, true);
        container.add(sign);
        signs.push({
          text: sign,
          baseAlpha: rng.float(0.55, 0.95),
          phase: rng.float(0, Math.PI * 2),
          speed: rng.float(0.5, 1.6),
        });
        base.fillStyle(tint, 0.12);
        base.fillRect(x + bw * 0.14, top + bh * 0.14, bw * 0.72, config.signSize * 1.45);
      }

      buildingIndex += 1;
      x += bw + rng.float(config.spacing * 0.4, config.spacing);
    }

    return {
      container,
      neon,
      windows,
      signs,
      factor: config.factor,
      drift: config.drift,
      phase: rng.float(0, Math.PI * 2),
    };
  }
}
