import Phaser from 'phaser';
import { LAYER } from '../../render/depth';
import type { InputManager } from '../input';

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/** Full wheel lock in degrees; the rim follows the thumb at this angle. */
const MAX_WHEEL_DEGREES = 108;
/** How fast the wheel catches the thumb while dragging (1/s). */
const STEER_FOLLOW = 22;
/** How fast the wheel springs back to centre after release (1/s). */
const STEER_RETURN = 11;
/** The wheel is 20 % see-through so the road and traffic stay readable. */
const WHEEL_ALPHA = 0.8;

/**
 * Design sizes in CSS px; layout multiplies them by the HUD scale.
 * Buttons are deliberately compact: on a 390 px tall phone the gas pedal is
 * 84 px across, the brake 64, the secondary circles 52.
 */
const WHEEL_RADIUS = 64;
const GAS_RADIUS = 42;
const BRAKE_RADIUS = 32;
const NITRO_RADIUS = 26;
/** Same size as the BRAKE pedal, per the mobile layout. */
const THROW_RADIUS = BRAKE_RADIUS;
const PAUSE_RADIUS = 18;

/** Shared neon accent for every touch control. */
const NEON = 0x00f0ff;

export interface TouchLayoutOptions {
  /** Usable edges after safe-area and banner insets. */
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Y of the wheel's bottom edge; the radio strip sits under it. */
  wheelBottom: number;
  scale: number;
  /** Minimap edges, used to keep the top button row out of its corner. */
  minimapLeft: number;
  minimapBottom: number;
}

export interface TouchLayoutResult {
  /** Top edge of the THROW button, used to keep the tutorial hint above it. */
  throwTop: number;
}

type PadIcon = 'gas' | 'brake' | 'nitro' | 'throw' | 'pause';

interface PadOptions {
  radius: number;
  icon: PadIcon;
  /** Fixed, language-neutral label (the N₂O badge and the THROW label). */
  text?: string;
  /** Label size relative to the pad radius. */
  textScale?: number;
  /** Tap instead of hold: release does not call `onRelease`. */
  momentary?: boolean;
  onPress: () => void;
  onRelease?: () => void;
}

/**
 * One round neon HUD control. It owns its pressed visuals and tracks the
 * pointer that pressed it, so a finger sliding off the pad keeps the pedal
 * down until it is lifted.
 */
class TouchPad {
  readonly container: Phaser.GameObjects.Container;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly iconGfx: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text | null;
  private readonly opts: PadOptions;
  private scale = 1;
  private radius = 1;
  private pressed = false;
  private pointerId: number | null = null;

  constructor(scene: Phaser.Scene, depth: number, opts: PadOptions) {
    this.opts = opts;
    this.gfx = scene.add.graphics();
    this.iconGfx = scene.add.graphics();
    this.label = opts.text
      ? scene.add
          .text(0, 0, opts.text, {
            fontFamily: MONO,
            fontSize: '11px',
            fontStyle: 'bold',
            color: '#9df7ff',
          })
          .setOrigin(0.5)
      : null;

    this.container = scene.add
      .container(0, 0, [this.gfx, this.iconGfx, ...(this.label ? [this.label] : [])])
      .setDepth(depth);
    this.container.setInteractive(new Phaser.Geom.Circle(0.5, 0.5, 0.5), Phaser.Geom.Circle.Contains);
    this.container.on('pointerdown', this.onPointerDown);
  }

  layout(x: number, y: number, scale: number): void {
    this.scale = scale;
    this.radius = this.opts.radius * scale;

    this.container.setPosition(x, y);
    this.container.setSize(this.radius * 2, this.radius * 2);
    if (this.container.input) {
      const hitArea = this.container.input.hitArea as Phaser.Geom.Circle;
      hitArea.setTo(this.radius, this.radius, this.radius);
    }

    if (this.label) {
      this.label.setFontSize(
        Math.round(this.opts.radius * (this.opts.textScale ?? 0.4) * scale),
      );
      this.label.setPosition(0, this.radius * 0.42);
    }
    this.redraw();
  }

  setText(text: string): void {
    this.label?.setText(text);
  }

  /** Scene-level pointerup: release only the pointer that pressed this pad. */
  handlePointerUp(pointer: Phaser.Input.Pointer): void {
    if (pointer.id !== this.pointerId) return;
    this.pointerId = null;
    this.setPressed(false);
    if (!this.opts.momentary) this.opts.onRelease?.();
  }

  release(): void {
    if (this.pointerId === null && !this.pressed) return;
    this.pointerId = null;
    this.setPressed(false);
    if (!this.opts.momentary) this.opts.onRelease?.();
  }

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer): void => {
    if (this.pointerId !== null) return;
    if (!pointer.wasTouch && !pointer.leftButtonDown()) return;
    this.pointerId = pointer.id;
    this.setPressed(true);
    this.opts.onPress();
  };

  private setPressed(value: boolean): void {
    if (this.pressed === value) return;
    this.pressed = value;
    this.redraw();
  }

  private redraw(): void {
    const g = this.gfx;
    const s = this.scale;
    const r = this.radius;
    g.clear();

    // Soft neon halo: overlapping translucent strokes imitate a blur.
    g.fillStyle(NEON, 0.035);
    g.fillCircle(0, 0, r + 6 * s);
    g.lineStyle(6 * s, NEON, 0.06);
    g.strokeCircle(0, 0, r + 3 * s);
    g.lineStyle(3 * s, NEON, 0.14);
    g.strokeCircle(0, 0, r + 1.5 * s);

    // Glassy body and ring.
    g.fillStyle(0x061a1e, 0.78);
    g.fillCircle(0, 0, r);
    g.fillStyle(NEON, this.pressed ? 0.16 : 0.05);
    g.fillCircle(0, 0, Math.max(2, r - 4 * s));
    g.lineStyle((this.opts.radius >= 38 ? 3.2 : 2.5) * s, NEON, this.pressed ? 1 : 0.9);
    g.strokeCircle(0, 0, r);
    g.lineStyle(1 * s, 0xffffff, 0.12);
    g.strokeCircle(0, 0, r - 4 * s);

    this.iconGfx.clear();
    this.iconGfx.setRotation(0);
    this.drawIcon(this.iconGfx, r, s);
  }

  private drawIcon(g: Phaser.GameObjects.Graphics, r: number, s: number): void {
    switch (this.opts.icon) {
      case 'gas':
        this.drawPedal(g, r, r * 0.42, r * 0.66, 4);
        break;
      case 'brake':
        this.drawPedal(g, r, r * 0.48, r * 0.6, 3);
        break;
      case 'nitro':
        this.drawBottle(g, r, s);
        break;
      case 'throw':
        this.drawPackage(g, r);
        break;
      case 'pause':
        this.drawPause(g, r, s);
        break;
    }
  }

  /** White pedal plate with a grid of dark holes. */
  private drawPedal(
    g: Phaser.GameObjects.Graphics,
    r: number,
    width: number,
    height: number,
    rows: number,
  ): void {
    const round = Math.max(2, r * 0.12);
    g.fillStyle(0xf4feff, 0.95);
    g.fillRoundedRect(-width / 2, -height / 2, width, height, round);
    g.fillStyle(0x06161a, 0.92);
    const hole = Math.max(1.1, r * 0.045);
    const dx = width * 0.24;
    const top = -height * 0.3;
    const step = rows > 1 ? (height * 0.6) / (rows - 1) : 0;
    for (let row = 0; row < rows; row++) {
      g.fillCircle(-dx, top + row * step, hole);
      g.fillCircle(dx, top + row * step, hole);
    }
  }

  /** Parcel box with a ribbon cross. */
  private drawPackage(g: Phaser.GameObjects.Graphics, r: number): void {
    const size = r * 0.52;
    const half = size / 2;
    const cy = -r * 0.16;
    g.fillStyle(0xf4feff, 0.95);
    g.fillRoundedRect(-half, cy - half, size, size, Math.max(2, r * 0.1));
    g.lineStyle(Math.max(1.2, r * 0.06), 0x06161a, 0.85);
    g.lineBetween(-half, cy - half * 0.35, half, cy - half * 0.35);
    g.lineBetween(0, cy - half, 0, cy + half);
    g.lineStyle(Math.max(1, r * 0.045), 0x06161a, 0.55);
    g.lineBetween(-half, cy + half * 0.35, half, cy + half * 0.35);
  }

  /** Tilted N₂O bottle with a small badge under it. */
  private drawBottle(g: Phaser.GameObjects.Graphics, r: number, s: number): void {
    this.iconGfx.setRotation(-0.5);
    const bw = r * 0.3;
    const bh = r * 0.52;
    g.fillStyle(0xe8feff, 0.95);
    g.fillRoundedRect(-bw / 2, -bh * 0.1 - r * 0.12, bw, bh, Math.max(2, r * 0.1));
    g.fillRect(-bw * 0.2, -bh * 0.5 - r * 0.12, bw * 0.4, bh * 0.42);
    g.fillStyle(NEON, 1);
    g.fillRect(-bw * 0.32, -bh * 0.62 - r * 0.12, bw * 0.64, Math.max(2, r * 0.1));
    g.lineStyle(1.2 * s, 0x06161a, 0.35);
    g.lineBetween(-bw * 0.3, bh * 0.12 - r * 0.12, bw * 0.3, bh * 0.12 - r * 0.12);
  }

  private drawPause(g: Phaser.GameObjects.Graphics, r: number, s: number): void {
    const barW = Math.max(2.5, r * 0.3);
    const barH = Math.max(6, r * 0.9);
    const gap = Math.max(2, r * 0.14);
    g.fillStyle(0xf4feff, this.pressed ? 1 : 0.92);
    g.fillRoundedRect(-gap / 2 - barW, -barH / 2, barW, barH, Math.max(1, s));
    g.fillRoundedRect(gap / 2, -barH / 2, barW, barH, Math.max(1, s));
  }
}

/**
 * Landscape touch HUD. Left column: the rotatable steering wheel above the
 * radio strip and speedometer. Right side: the big GAS pedal with BRAKE to
 * its left and NITRO above it. The larger THROW button is centred on the
 * speedometer's X axis and the wheel's Y axis. A compact pause button sits
 * top-left.
 *
 * Steering is analog: dragging horizontally on the wheel turns the rim and
 * releases into a spring-back; pedals are held, so one thumb can hold gas
 * while the other steers or taps nitro.
 */
export class TouchControls {
  private readonly root: Phaser.GameObjects.Container;
  private readonly wheel: Phaser.GameObjects.Container;
  private readonly wheelBase: Phaser.GameObjects.Graphics;
  private readonly wheelGfx: Phaser.GameObjects.Graphics;
  private readonly wheelSpin: Phaser.GameObjects.Container;
  private readonly wheelZone: Phaser.GameObjects.Zone;
  private readonly gas: TouchPad;
  private readonly brake: TouchPad;
  private readonly nitro: TouchPad;
  private readonly throwPad: TouchPad;
  private readonly pausePad: TouchPad;

  private readonly scene: Phaser.Scene;
  private readonly controls: InputManager;

  private scale = 1;
  private wheelRadius = WHEEL_RADIUS;
  private steerTravel = WHEEL_RADIUS * 1.2;
  private steer = 0;
  private steerTarget = 0;
  private steerPointer: number | null = null;
  private steerStartX = 0;
  private steerStartSteer = 0;

  constructor(scene: Phaser.Scene, controls: InputManager, onPause: () => void, throwLabel: string) {
    this.scene = scene;
    this.controls = controls;

    this.root = scene.add.container(0, 0).setDepth(LAYER.ui + 6);

    this.wheelBase = scene.add.graphics();
    this.wheelGfx = scene.add.graphics();
    this.wheelSpin = scene.add.container(0, 0, [this.wheelGfx]);
    this.wheelZone = scene.add.zone(0, 0, 1, 1).setOrigin(0.5, 0.5);
    this.wheelZone.setInteractive(
      new Phaser.Geom.Circle(0.5, 0.5, 0.5),
      (area: Phaser.Geom.Circle, x: number, y: number) =>
        Phaser.Geom.Circle.Contains(area, x, y),
    );
    this.wheel = scene.add.container(0, 0, [this.wheelBase, this.wheelSpin, this.wheelZone]);
    this.wheel.setAlpha(WHEEL_ALPHA);
    this.root.add(this.wheel);

    this.gas = new TouchPad(scene, LAYER.ui + 6, {
      radius: GAS_RADIUS,
      icon: 'gas',
      onPress: () => this.controls.setTouchGas(true),
      onRelease: () => this.controls.setTouchGas(false),
    });
    // One pedal for both jobs: while rolling it is the handbrake/brake, once
    // stopped the negative throttle turns into reverse (see updateVehicle).
    this.brake = new TouchPad(scene, LAYER.ui + 6, {
      radius: BRAKE_RADIUS,
      icon: 'brake',
      onPress: () => {
        this.controls.setTouchBrake(true);
        this.controls.setTouchReverse(true);
      },
      onRelease: () => {
        this.controls.setTouchBrake(false);
        this.controls.setTouchReverse(false);
      },
    });
    this.nitro = new TouchPad(scene, LAYER.ui + 6, {
      radius: NITRO_RADIUS,
      icon: 'nitro',
      text: 'N₂O',
      onPress: () => this.controls.setTouchNitro(true),
      onRelease: () => this.controls.setTouchNitro(false),
    });
    this.throwPad = new TouchPad(scene, LAYER.ui + 6, {
      radius: THROW_RADIUS,
      icon: 'throw',
      text: throwLabel,
      textScale: 0.34,
      momentary: true,
      onPress: () => this.controls.queueThrow(),
    });
    this.pausePad = new TouchPad(scene, LAYER.ui + 6, {
      radius: PAUSE_RADIUS,
      icon: 'pause',
      momentary: true,
      onPress: onPause,
    });

    this.root.add([
      this.gas.container,
      this.brake.container,
      this.nitro.container,
      this.throwPad.container,
      this.pausePad.container,
    ]);

    this.wheelZone.on('pointerdown', this.onWheelDown);
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove);
    scene.input.on(Phaser.Input.Events.POINTER_UP, this.onPointerUp);
    scene.game.events.on(Phaser.Core.Events.BLUR, this.releaseAll);
    // A mouse released outside the canvas still has to lift the pads.
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('pointercancel', this.onWindowPointerCancel);
  }

  layout(opts: TouchLayoutOptions): TouchLayoutResult {
    const { left, right, top, bottom, wheelBottom, scale: s, minimapLeft, minimapBottom } = opts;
    this.scale = s;

    const radius = Math.min(WHEEL_RADIUS * s, Math.max(46 * s, wheelBottom * 0.24));
    this.wheelRadius = radius;
    this.steerTravel = radius * 1.2;

    const wheelX = left + 16 * s + radius;
    const wheelY = wheelBottom - radius;
    this.wheel.setPosition(wheelX, wheelY);
    this.wheelZone.setSize(radius * 2.2, radius * 2.2);
    if (this.wheelZone.input) {
      const hitArea = this.wheelZone.input.hitArea as Phaser.Geom.Circle;
      hitArea.setTo(radius * 1.1, radius * 1.1, radius * 1.1);
    }
    this.drawWheel();

    // 2×2 cluster anchored to the bottom-right corner.
    const gasX = right - 56 * s;
    const gasY = bottom - 56 * s;
    this.gas.layout(gasX, gasY, s);

    const brakeX = gasX - (GAS_RADIUS + 18 + BRAKE_RADIUS) * s;
    this.brake.layout(brakeX, gasY, s);

    const topY = bottom - 142 * s;
    let nitroX = gasX;

    // On very short screens the nitro would reach the minimap; slide it left
    // instead of covering the map.
    const topRadius = NITRO_RADIUS * s;
    if (topY - topRadius < minimapBottom + 4 * s) {
      nitroX = Math.min(nitroX, minimapLeft - 4 * s - topRadius);
    }
    this.nitro.layout(nitroX, topY, s);

    // THROW is the same size as BRAKE and sits just to its left.
    const throwRadius = THROW_RADIUS * s;
    const throwX = brakeX - (BRAKE_RADIUS + 10 + THROW_RADIUS) * s;
    this.throwPad.layout(throwX, gasY, s);

    this.pausePad.layout(left + 34 * s, top + 34 * s, s);
    return { throwTop: gasY - throwRadius };
  }

  update(dt: number): void {
    const rate = this.steerPointer === null ? STEER_RETURN : STEER_FOLLOW;
    const k = Math.min(1, dt * rate);
    this.steer += (this.steerTarget - this.steer) * k;
    if (this.steerPointer === null && Math.abs(this.steer) < 0.003) this.steer = 0;

    this.wheelSpin.setAngle(this.steer * MAX_WHEEL_DEGREES);
    this.controls.setTouchSteer(this.steer);
  }

  setThrowLabel(text: string): void {
    this.throwPad.setText(text);
  }

  /** Drops every held input and snaps the wheel back to centre. */
  releaseAll = (): void => {
    this.steerPointer = null;
    this.steerTarget = 0;
    this.steer = 0;
    this.wheelSpin.setAngle(0);
    this.controls.setTouchSteer(0);
    this.gas.release();
    this.brake.release();
    this.nitro.release();
    this.throwPad.release();
    this.pausePad.release();
  };

  destroy(): void {
    this.scene.input.off(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove);
    this.scene.input.off(Phaser.Input.Events.POINTER_UP, this.onPointerUp);
    this.scene.game.events.off(Phaser.Core.Events.BLUR, this.releaseAll);
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    window.removeEventListener('pointercancel', this.onWindowPointerCancel);
    this.releaseAll();
    this.root.destroy(true);
  }

  private drawWheel(): void {
    const R = this.wheelRadius;
    const s = this.scale;
    const rim = 13 * s;
    const rimR = R - rim / 2;

    // Static halo behind the rim: cyan glow with a faint magenta outer edge.
    const base = this.wheelBase;
    base.clear();
    base.fillStyle(NEON, 0.03);
    base.fillCircle(0, 0, R + 14 * s);
    base.lineStyle(7 * s, 0xff2a85, 0.05);
    base.strokeCircle(0, 0, R + 9 * s);
    base.lineStyle(2.5 * s, NEON, 0.14);
    base.strokeCircle(0, 0, R + 6 * s);
    base.fillStyle(0x0a0512, 0.42);
    base.fillCircle(0, 0, R + 2 * s);

    const g = this.wheelGfx;
    g.clear();

    // Tyre: a dark torus with a bevelled edge.
    g.lineStyle(rim + 2 * s, 0x0b0614, 1);
    g.strokeCircle(0, 0, rimR);
    g.lineStyle(rim, 0x241536, 1);
    g.strokeCircle(0, 0, rimR);

    // Grip notches rotate with the wheel and give it a race-wheel texture.
    const ticks = 20;
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const r0 = rimR - rim * 0.18;
      const r1 = rimR + rim * 0.18;
      g.lineStyle(1.1 * s, 0x0c0616, 0.3);
      g.lineBetween(cos * r0, sin * r0, cos * r1, sin * r1);
      g.lineStyle(0.7 * s, 0x9df7ff, 0.06);
      g.lineBetween(cos * (r0 + s), sin * (r0 + s), cos * (r1 - s), sin * (r1 - s));
    }

    // Soft bevel arcs: light from the upper left, shadow at the lower right.
    g.beginPath();
    g.arc(0, 0, rimR - rim * 0.22, Math.PI * 1.05, Math.PI * 1.95, false);
    g.lineStyle(2.5 * s, 0xff9ac9, 0.16);
    g.strokePath();
    g.beginPath();
    g.arc(0, 0, rimR - rim * 0.34, Math.PI * 1.12, Math.PI * 1.72, false);
    g.lineStyle(1.4 * s, 0xd9fbff, 0.2);
    g.strokePath();
    g.beginPath();
    g.arc(0, 0, rimR + rim * 0.2, Math.PI * 0.05, Math.PI * 0.95, false);
    g.lineStyle(2.5 * s, 0x050308, 0.4);
    g.strokePath();

    // Neon edges: magenta outside, cyan inside.
    g.lineStyle(2 * s, 0xff2a85, 0.9);
    g.strokeCircle(0, 0, R - s);
    g.lineStyle(1.2 * s, 0xff9ac9, 0.35);
    g.strokeCircle(0, 0, R - 3.2 * s);
    g.lineStyle(1.6 * s, NEON, 0.55);
    g.strokeCircle(0, 0, R - rim + 1.2 * s);

    // Three tapered spokes with a cyan edge and a magenta centre line.
    const hubRadius = 24 * s;
    const spokeOuter = R - rim + 3 * s;
    const spoke = (angle: number): void => {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const p = (x: number, y: number): Phaser.Geom.Point =>
        new Phaser.Geom.Point(x * cos - y * sin, x * sin + y * cos);
      const inner = hubRadius * 0.72;
      const points = [
        p(inner, -9 * s),
        p(spokeOuter, -6 * s),
        p(spokeOuter, 6 * s),
        p(inner, 9 * s),
      ];
      g.fillStyle(0x271740, 1);
      g.fillPoints(points, true);
      g.lineStyle(1.2 * s, NEON, 0.28);
      g.strokePoints(points, true);
      const centreIn = p(inner + 2 * s, 0);
      const centreOut = p(spokeOuter - 3 * s, 0);
      g.lineStyle(1 * s, 0xff2a85, 0.22);
      g.lineBetween(centreIn.x, centreIn.y, centreOut.x, centreOut.y);
    };
    spoke(0);
    spoke(Math.PI);
    spoke(Math.PI / 2);

    // Hub plate: dark centre, magenta outer ring, cyan inner ring and gloss.
    g.fillStyle(0x0a0512, 1);
    g.fillCircle(0, 0, 27 * s);
    g.lineStyle(1.8 * s, 0xff2a85, 0.8);
    g.strokeCircle(0, 0, 27 * s);
    g.fillStyle(0x241536, 1);
    g.fillCircle(0, 0, 21.5 * s);
    g.lineStyle(1.6 * s, NEON, 0.75);
    g.strokeCircle(0, 0, 21.5 * s);
    g.fillStyle(NEON, 0.08);
    g.fillCircle(0, 0, 17 * s);
    g.beginPath();
    g.arc(0, 0, 24 * s, Math.PI * 1.05, Math.PI * 1.55, false);
    g.lineStyle(2 * s, 0xd9fbff, 0.28);
    g.strokePath();
    g.fillStyle(NEON, 0.9);
    g.fillCircle(0, 0, 2.6 * s);

    // Top-centre magenta marker makes the rotation readable at a glance.
    g.lineStyle(3.5 * s, 0xff2a85, 0.95);
    g.beginPath();
    g.arc(0, 0, rimR, -Math.PI / 2 - 0.16, -Math.PI / 2 + 0.16, false);
    g.strokePath();
    g.fillStyle(0xff9ac9, 0.9);
    g.fillCircle(0, -rimR, 2.2 * s);
  }

  private readonly onWheelDown = (pointer: Phaser.Input.Pointer): void => {
    if (this.steerPointer !== null) return;
    this.steerPointer = pointer.id;
    this.steerStartX = pointer.x;
    this.steerStartSteer = this.steerTarget;
  };

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (pointer.id !== this.steerPointer) return;
    const dx = pointer.x - this.steerStartX;
    const next = this.steerStartSteer + dx / this.steerTravel;
    this.steerTarget = Math.max(-1, Math.min(1, next));
  };

  private readonly onPointerUp = (pointer: Phaser.Input.Pointer): void => {
    if (pointer.id === this.steerPointer) {
      this.steerPointer = null;
      this.steerTarget = 0;
    }
    this.gas.handlePointerUp(pointer);
    this.brake.handlePointerUp(pointer);
    this.nitro.handlePointerUp(pointer);
    this.throwPad.handlePointerUp(pointer);
    this.pausePad.handlePointerUp(pointer);
  };

  /** Mouse lifted outside the canvas: Phaser never sees the matching up. */
  private readonly onWindowPointerUp = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    this.releaseAll();
  };

  private readonly onWindowPointerCancel = (): void => {
    this.releaseAll();
  };
}
