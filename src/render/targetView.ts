import Phaser from 'phaser';
import { DELIVERY } from '../content/balance';
import { solveThrow } from '../sim/delivery';
import type { SimState } from '../sim/types';
import { LAYER } from './depth';
import { project, type ViewTransform } from './projection';

const ARC_SAMPLES = 22;
const ARC_SAMPLES_LOW = 12;
const NAV_MARGIN_X = 58;
const NAV_MARGIN_TOP = 116;
const NAV_MARGIN_BOTTOM = 58;

const PINK = 0xff2a85;
const CYAN = 0x00f0ff;
const ARC_GREEN = 0x39ff88;

/**
 * Delivery feedback: pulsing balcony beacon, ballistic preview arc, package
 * trails and the off-screen arrow. All procedural, one Graphics each.
 */
export class TargetView {
  private readonly world: Phaser.GameObjects.Graphics;
  private readonly nav: Phaser.GameObjects.Graphics;
  private readonly distance: Phaser.GameObjects.Text;
  private arcSamples = ARC_SAMPLES;

  constructor(scene: Phaser.Scene) {
    this.world = scene.add.graphics().setDepth(LAYER.fx + 20);
    this.world.setBlendMode(Phaser.BlendModes.ADD);
    this.nav = scene.add.graphics().setDepth(LAYER.ui - 10);
    this.distance = scene.add
      .text(0, 0, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#9df7ff',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui)
      .setVisible(false);
  }

  setQuality(quality: 'low' | 'high'): void {
    this.arcSamples = quality === 'low' ? ARC_SAMPLES_LOW : ARC_SAMPLES;
  }

  render(
    state: SimState,
    view: ViewTransform,
    width: number,
    height: number,
    scale = 1,
  ): void {
    const world = this.world;
    world.clear();
    this.nav.clear();
    this.distance.setVisible(false);

    const target = state.delivery.target >= 0 ? state.city.targets[state.delivery.target] : undefined;
    if (!target) return;

    const color = state.delivery.aimed ? CYAN : PINK;
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 4.2);
    const spin = state.time * 1.1;
    const zoom = view.zoom;
    const screen = project(view, target.x, target.y, target.z);
    const ground = project(view, target.x, target.y, 0);
    const radius = Math.max(10, zoom * (0.95 + pulse * 0.18));

    // Ground pad: soft pool and one orbiting arc.
    world.fillStyle(color, 0.05 + pulse * 0.04);
    world.fillEllipse(ground.x, ground.y, zoom * 4.2, zoom * 2);
    world.lineStyle(1.5, color, 0.3 + pulse * 0.12);
    world.strokeEllipse(ground.x, ground.y, zoom * 3.2, zoom * 1.5);
    world.lineStyle(2, color, 0.55);
    world.beginPath();
    world.arc(ground.x, ground.y, Math.max(8, zoom * 1.25), spin, spin + 1.3, false);
    world.strokePath();

    // Beam: a soft wide glow, a bright core and a few rising sparks.
    if (Math.abs(ground.y - screen.y) > 2) {
      world.lineStyle(6, color, 0.05);
      world.lineBetween(ground.x, ground.y, screen.x, screen.y);
      world.lineStyle(1.5, color, 0.4 + pulse * 0.2);
      world.lineBetween(ground.x, ground.y, screen.x, screen.y);

      for (let i = 0; i < 3; i++) {
        const t = (state.time * 0.38 + i / 3) % 1;
        world.fillStyle(color, 0.2 + t * 0.5);
        world.fillCircle(
          ground.x + (screen.x - ground.x) * t,
          ground.y + (screen.y - ground.y) * t,
          Math.max(1, zoom * 0.05 + t),
        );
      }
    }

    // Floating mark: soft halo, one pulsing ring and a bobbing diamond.
    world.fillStyle(color, 0.06);
    world.fillCircle(screen.x, screen.y, radius * 1.9);
    world.lineStyle(2, color, 0.8);
    world.strokeCircle(screen.x, screen.y, radius);

    const bob = Math.sin(state.time * 3.2) * zoom * 0.07;
    const cy = screen.y + bob;
    const d = Math.max(5, zoom * 0.4);
    const diamond = [
      new Phaser.Geom.Point(screen.x, cy - d),
      new Phaser.Geom.Point(screen.x + d, cy),
      new Phaser.Geom.Point(screen.x, cy + d),
      new Phaser.Geom.Point(screen.x - d, cy),
    ];
    world.fillStyle(color, 0.14);
    world.fillPoints(diamond, true);
    world.lineStyle(2, color, 0.95);
    world.strokePoints(diamond, true);
    world.fillStyle(0xffffff, 0.85);
    world.fillCircle(screen.x, cy, Math.max(1.5, zoom * 0.06));

    if (state.delivery.aimed) {
      const arc = solveThrow(state.player, target);
      let previous: { x: number; y: number } | null = null;

      for (let i = 0; i <= this.arcSamples; i++) {
        const t = (arc.flight * i) / this.arcSamples;
        const z = arc.startZ + arc.vz * t - 0.5 * DELIVERY.gravity * t * t;
        const point = project(view, arc.startX + arc.vx * t, arc.startY + arc.vy * t, Math.max(0, z));
        const ratio = i / this.arcSamples;

        if (previous) {
          // Glow underneath, then a bright green core: the arc is the main
          // "throw is allowed" signal now that heading no longer matters.
          world.lineStyle(8, ARC_GREEN, 0.06 + ratio * 0.1);
          world.lineBetween(previous.x, previous.y, point.x, point.y);
          world.lineStyle(3, ARC_GREEN, 0.34 + ratio * 0.62);
          world.lineBetween(previous.x, previous.y, point.x, point.y);
        }
        previous = point;
      }

      const tip = project(view, arc.startX + arc.vx * arc.flight, arc.startY + arc.vy * arc.flight, target.z);
      world.fillStyle(ARC_GREEN, 0.9);
      world.fillCircle(tip.x, tip.y, Math.max(3, view.zoom * 0.22));
    }

    for (const pkg of state.delivery.packages) {
      const point = project(view, pkg.x, pkg.y, Math.max(0, pkg.z));
      const shadow = project(view, pkg.x, pkg.y, 0);
      world.fillStyle(0x000000, 0.25);
      world.fillCircle(shadow.x, shadow.y, Math.max(2, view.zoom * 0.18));
      world.fillStyle(0xffd9a0, 0.85);
      world.fillCircle(point.x, point.y, Math.max(2, view.zoom * 0.26));
      world.fillStyle(0xff7b00, 0.25);
      world.fillCircle(point.x, point.y, Math.max(4, view.zoom * 0.6));
    }

    const onScreen =
      screen.x > 44 && screen.x < width - 44 && screen.y > 84 && screen.y < height - 44;

    const meters = Math.round(
      Math.hypot(target.x - state.player.x, target.y - state.player.y),
    );
    const label = `${meters} m`;

    this.distance.setFontSize(Math.round(14 * scale));

    if (onScreen) {
      this.distance.setPosition(ground.x, ground.y + view.zoom * 1.6 + 14 * scale);
      this.distance.setText(label);
      this.distance.setColor(state.delivery.aimed ? '#9dffbe' : '#ffd9f0');
      this.distance.setVisible(true);
      return;
    }

    const dx = screen.x - width / 2;
    const dy = screen.y - height / 2;
    const length = Math.hypot(dx, dy);
    if (length < 1) return;

    const marginX = NAV_MARGIN_X * scale;
    const marginY = (dy < 0 ? NAV_MARGIN_TOP : NAV_MARGIN_BOTTOM) * scale;
    const fit = Math.min(
      (width / 2 - marginX) / Math.abs(dx || 1e-6),
      (height / 2 - marginY) / Math.abs(dy || 1e-6),
    );
    const ax = width / 2 + dx * fit;
    const ay = height / 2 + dy * fit;
    const angle = Math.atan2(dy, dx);
    const size = 13 * scale;

    const tipX = ax + Math.cos(angle) * size;
    const tipY = ay + Math.sin(angle) * size;
    this.nav.fillStyle(color, 0.92);
    this.nav.fillTriangle(
      tipX,
      tipY,
      ax + Math.cos(angle + 2.5) * size,
      ay + Math.sin(angle + 2.5) * size,
      ax + Math.cos(angle - 2.5) * size,
      ay + Math.sin(angle - 2.5) * size,
    );
    this.nav.lineStyle(2, color, 0.35);
    this.nav.strokeCircle(ax, ay, size + 5);

    this.distance.setPosition(ax - Math.cos(angle) * 34 * scale, ay - Math.sin(angle) * 34 * scale);
    this.distance.setText(label);
    this.distance.setColor('#ffd9f0');
    this.distance.setVisible(true);
  }

  clear(): void {
    this.world.clear();
    this.nav.clear();
    this.distance.setVisible(false);
  }
}
