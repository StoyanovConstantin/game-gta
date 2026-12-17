import Phaser from 'phaser';

/** Default outline colour for menu buttons. */
export const BUTTON_ACCENT = 0x22eecc;

export type ButtonVariant = 'primary' | 'secondary' | 'muted';

export interface ButtonOptions {
  x: number;
  y: number;
  label: string;
  width?: number;
  height?: number;
  /** Legacy shortcut for `variant: 'primary'`. */
  primary?: boolean;
  variant?: ButtonVariant;
  fontSize?: number;
  /** Outline colour override; defaults to the variant palette. */
  accent?: number;
  onClick: () => void;
}

export interface ButtonHandle {
  container: Phaser.GameObjects.Container;
  setLabel(text: string): void;
  setPosition(x: number, y: number): void;
  setEnabled(enabled: boolean): void;
  setVisible(visible: boolean): void;
  /** UI scale; the press animation stays relative to it. */
  setBaseScale(scale: number): void;
}

interface Palette {
  top: number;
  bottom: number;
  hoverTop: number;
  hoverBottom: number;
  border: number;
  hoverBorder: number;
  text: string;
  hoverText: string;
  comet: number;
  cometAlpha: number;
}

/** Cyan-on-navy arcade palette from the menu mock-up. */
const PALETTES: Record<ButtonVariant, Palette> = {
  primary: {
    top: 0x3af9e5,
    bottom: 0x13d2bb,
    hoverTop: 0x66ffec,
    hoverBottom: 0x22e8cf,
    border: 0x9dfff2,
    hoverBorder: 0xe8fffc,
    text: '#031416',
    hoverText: '#010b0c',
    comet: 0xffffff,
    cometAlpha: 0.9,
  },
  secondary: {
    top: 0x0b1f36,
    bottom: 0x061421,
    hoverTop: 0x13324f,
    hoverBottom: 0x0a2033,
    border: 0x22eecc,
    hoverBorder: 0x8bfff2,
    text: '#ffffff',
    hoverText: '#e6fffb',
    comet: 0x22eecc,
    cometAlpha: 0.9,
  },
  muted: {
    top: 0x333d49,
    bottom: 0x232b35,
    hoverTop: 0x3f4c5b,
    hoverBottom: 0x2b3642,
    border: 0x7e8d9d,
    hoverBorder: 0xb8c6d4,
    text: '#d6e0ea',
    hoverText: '#ffffff',
    comet: 0xb8c6d4,
    cometAlpha: 0.65,
  },
};

interface PerimeterPoint {
  x: number;
  y: number;
}

/**
 * Neon arcade button: square corners, cyan frame and a comet travelling along
 * the border. Primary is filled cyan with dark text; secondary is dark navy
 * with a cyan frame; muted is the grey sound-toggle style.
 */
export function createButton(scene: Phaser.Scene, options: ButtonOptions): ButtonHandle {
  const width = options.width ?? 340;
  const height = options.height ?? 64;
  const variant: ButtonVariant = options.variant ?? (options.primary ? 'primary' : 'secondary');
  const palette = PALETTES[variant];
  const accent = options.accent ?? palette.border;

  const background = scene.add.graphics();
  const tracer = scene.add.graphics();
  const label = scene.add
    .text(0, 0, options.label, {
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: `${options.fontSize ?? 22}px`,
      fontStyle: 'bold',
      color: palette.text,
    })
    .setOrigin(0.5);

  const container = scene.add.container(options.x, options.y, [background, tracer, label]);
  container.setSize(width, height);
  // Phaser adds displayOrigin to the local point before testing containers, so
  // the hit area starts at (0, 0)', not at (-width/2, -height/2).
  container.setInteractive(
    new Phaser.Geom.Rectangle(0, 0, width, height),
    Phaser.Geom.Rectangle.Contains,
  );

  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const perimeter = 2 * (width + height);
  const trailLength = perimeter * 0.17;
  const trailSteps = 12;
  const bracket = Math.max(9, Math.min(width, height) * 0.28);

  let hovered = false;
  let pressed = false;
  let enabled = true;
  let baseScale = 1;
  let phase = 0;

  const draw = (): void => {
    background.clear();
    const top = hovered ? palette.hoverTop : palette.top;
    const bottom = hovered ? palette.hoverBottom : palette.bottom;
    background.fillGradientStyle(top, top, bottom, bottom, enabled ? 1 : 0.4);
    background.fillRect(-halfWidth, -halfHeight, width, height);

    // Static outline: one thin square frame, no rounded corners.
    const border = hovered ? palette.hoverBorder : accent;
    const baseAlpha = variant === 'primary' ? 0.9 : 0.72;
    background.lineStyle(2, border, enabled ? (hovered ? 1 : baseAlpha) : 0.18);
    background.strokeRect(-halfWidth + 1, -halfHeight + 1, width - 2, height - 2);

    // Heavier corner brackets make the square silhouette read as a frame.
    const bracketAlpha = enabled ? (hovered ? 1 : 0.82) : 0.2;
    background.lineStyle(3, border, bracketAlpha);
    const corners = [
      { x: -halfWidth, y: -halfHeight, sx: 1, sy: 1 },
      { x: halfWidth, y: -halfHeight, sx: -1, sy: 1 },
      { x: -halfWidth, y: halfHeight, sx: 1, sy: -1 },
      { x: halfWidth, y: halfHeight, sx: -1, sy: -1 },
    ];
    for (const corner of corners) {
      background.lineBetween(corner.x, corner.y, corner.x + bracket * corner.sx, corner.y);
      background.lineBetween(corner.x, corner.y, corner.x, corner.y + bracket * corner.sy);
    }

    label.setAlpha(enabled ? 1 : 0.4);
    label.setColor(hovered ? palette.hoverText : palette.text);
    tracer.setVisible(enabled);
  };

  const perimeterPoint = (distance: number): PerimeterPoint => {
    let d = distance % perimeter;
    if (d < 0) d += perimeter;
    if (d < width) return { x: -halfWidth + d, y: -halfHeight };
    d -= width;
    if (d < height) return { x: halfWidth, y: -halfHeight + d };
    d -= height;
    if (d < width) return { x: halfWidth - d, y: halfHeight };
    d -= width;
    return { x: -halfWidth, y: halfHeight - d };
  };

  const drawTracer = (): void => {
    tracer.clear();
    if (!enabled || !container.visible) return;

    const head = phase * perimeter;
    const intensity = (hovered ? 1 : 0.78) * palette.cometAlpha;

    // Comet tail: twelve short segments with a quadratic falloff.
    for (let i = 0; i < trailSteps; i++) {
      const from = head - (trailLength * i) / trailSteps;
      const to = head - (trailLength * (i + 1)) / trailSteps;
      const a = perimeterPoint(from);
      const b = perimeterPoint(to);
      const fade = 1 - i / trailSteps;
      tracer.lineStyle(2, palette.comet, fade * fade * 0.85 * intensity);
      tracer.lineBetween(a.x, a.y, b.x, b.y);
    }

    // Bright head plus a soft halo so the motion reads at a glance.
    const tip = perimeterPoint(head);
    tracer.fillStyle(0xffffff, 0.9 * intensity);
    tracer.fillCircle(tip.x, tip.y, 1.9);
    tracer.fillStyle(palette.comet, 0.32 * intensity);
    tracer.fillCircle(tip.x, tip.y, 4.2);
  };

  const tween = scene.tweens.add({
    targets: { value: 0 },
    value: 1,
    duration: 2600,
    repeat: -1,
    ease: 'Linear',
    onUpdate: (tweenInstance) => {
      const target = tweenInstance.targets[0] as { value: number };
      phase = target.value;
      drawTracer();
    },
  });

  draw();
  drawTracer();

  container.once(Phaser.GameObjects.Events.DESTROY, () => {
    tween.remove();
  });

  container.on('pointerover', () => {
    hovered = true;
    tween.timeScale = 1.9;
    draw();
  });

  container.on('pointerout', () => {
    hovered = false;
    pressed = false;
    tween.timeScale = 1;
    container.setScale(baseScale);
    draw();
  });

  container.on('pointerdown', () => {
    if (!enabled) return;
    pressed = true;
    container.setScale(baseScale * 0.98);
  });

  container.on('pointerup', () => {
    container.setScale(baseScale);
    if (!enabled || !pressed) return;
    pressed = false;
    options.onClick();
  });

  return {
    container,
    setLabel(text: string): void {
      label.setText(text);
    },
    setPosition(x: number, y: number): void {
      container.setPosition(x, y);
    },
    setEnabled(value: boolean): void {
      enabled = value;
      draw();
      drawTracer();
    },
    setVisible(value: boolean): void {
      container.setVisible(value);
    },
    setBaseScale(value: number): void {
      baseScale = value;
      container.setScale(value);
    },
  };
}
