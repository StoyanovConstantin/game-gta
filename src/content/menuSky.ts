/**
 * Menu-only sky cycle. The gameplay world uses `content/daylight.ts`; the menu
 * is decorative, so it runs its own slow loop and interpolates a richer set of
 * colours (sky gradient corners, horizon glow, sun/moon, neon strength).
 */

export interface MenuSkyPalette {
  topLeft: number;
  topRight: number;
  bottomLeft: number;
  bottomRight: number;
  /** Glow just above the horizon line. */
  horizon: number;
  horizonAlpha: number;
  /** Dim band below the horizon glow. */
  band: number;
  bandAlpha: number;
  /** Fill under the horizon (the outrun grid floor). */
  ground: number;
  /** 0 = full day, 1 = deep night. Drives stars, neon and the moon. */
  night: number;
  sun: number;
  sunCore: number;
  sunAlpha: number;
  /** 0 = sun at the horizon, 1 = high in the sky. */
  sunLift: number;
  /** Horizontal position of the sun, 0..1 of the screen width. */
  sunX: number;
  moon: number;
  moonAlpha: number;
  /** Multiplier for the perspective grid lines. */
  grid: number;
  /** Multiplier for lit windows and neon signs. */
  neon: number;
}

/** Full sunset → night → dawn → day → sunset loop, seconds. */
export const MENU_CYCLE_SECONDS = 180;

/** The menu opens on the sunset look it had before the cycle existed. */
export const MENU_START_PHASE = 0.25;

const DAY: MenuSkyPalette = {
  topLeft: 0x1c5c9c,
  topRight: 0x2f86c9,
  bottomLeft: 0xffd9a0,
  bottomRight: 0xffc2c8,
  horizon: 0xfff0c8,
  horizonAlpha: 0.2,
  band: 0x2a1b4a,
  bandAlpha: 0.12,
  ground: 0x241a3e,
  night: 0,
  sun: 0xfff0c0,
  sunCore: 0xffd36b,
  sunAlpha: 1,
  sunLift: 1,
  sunX: 0.8,
  moon: 0xdfe8ff,
  moonAlpha: 0,
  grid: 0.5,
  neon: 0.25,
};

const SUNSET: MenuSkyPalette = {
  topLeft: 0x0a0512,
  topRight: 0x12081f,
  bottomLeft: 0xff7b00,
  bottomRight: 0xff2a85,
  horizon: 0xff7b00,
  horizonAlpha: 0.1,
  band: 0x1a0b2e,
  bandAlpha: 0.28,
  ground: 0x0a0512,
  night: 0.3,
  sun: 0xff7b00,
  sunCore: 0xffd9a0,
  sunAlpha: 1,
  sunLift: 0,
  sunX: 0.52,
  moon: 0xdfe8ff,
  moonAlpha: 0,
  grid: 1,
  neon: 0.95,
};

const NIGHT: MenuSkyPalette = {
  topLeft: 0x03040c,
  topRight: 0x070b1a,
  bottomLeft: 0x2a1b4a,
  bottomRight: 0x3b2358,
  horizon: 0x6b5bff,
  horizonAlpha: 0.08,
  band: 0x05040c,
  bandAlpha: 0.32,
  ground: 0x05040c,
  night: 1,
  sun: 0xff7b00,
  sunCore: 0xffd9a0,
  sunAlpha: 0,
  sunLift: 0,
  sunX: 0.52,
  moon: 0xdfe8ff,
  moonAlpha: 1,
  grid: 0.8,
  neon: 1,
};

const DAWN: MenuSkyPalette = {
  topLeft: 0x201636,
  topRight: 0x33204d,
  bottomLeft: 0xff9a8c,
  bottomRight: 0xffc48a,
  horizon: 0xffb3a0,
  horizonAlpha: 0.16,
  band: 0x2a0f2a,
  bandAlpha: 0.18,
  ground: 0x140b24,
  night: 0.45,
  sun: 0xffa070,
  sunCore: 0xffe0c0,
  sunAlpha: 0.9,
  sunLift: 0.35,
  sunX: 0.28,
  moon: 0xdfe8ff,
  moonAlpha: 0.15,
  grid: 0.85,
  neon: 0.65,
};

const KEYS = [
  { at: 0, palette: DAY },
  { at: 0.25, palette: SUNSET },
  { at: 0.5, palette: NIGHT },
  { at: 0.75, palette: DAWN },
  { at: 1, palette: DAY },
] as const;

const smooth = (t: number): number => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function mixColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (
    (Math.round(lerp(ar, br, t)) << 16) |
    (Math.round(lerp(ag, bg, t)) << 8) |
    Math.round(lerp(ab, bb, t))
  );
}

/** `phase` is 0..1, wrapping around the loop. */
export function sampleMenuSky(phase: number): MenuSkyPalette {
  const p = ((phase % 1) + 1) % 1;

  let index = 0;
  while (index < KEYS.length - 2 && p > KEYS[index + 1]!.at) index++;
  const from = KEYS[index]!;
  const to = KEYS[index + 1]!;
  const span = to.at - from.at;
  const raw = span > 0 ? (p - from.at) / span : 0;
  const t = smooth(raw);
  const a = from.palette;
  const b = to.palette;

  return {
    topLeft: mixColor(a.topLeft, b.topLeft, t),
    topRight: mixColor(a.topRight, b.topRight, t),
    bottomLeft: mixColor(a.bottomLeft, b.bottomLeft, t),
    bottomRight: mixColor(a.bottomRight, b.bottomRight, t),
    horizon: mixColor(a.horizon, b.horizon, t),
    horizonAlpha: lerp(a.horizonAlpha, b.horizonAlpha, t),
    band: mixColor(a.band, b.band, t),
    bandAlpha: lerp(a.bandAlpha, b.bandAlpha, t),
    ground: mixColor(a.ground, b.ground, t),
    night: lerp(a.night, b.night, t),
    sun: mixColor(a.sun, b.sun, t),
    sunCore: mixColor(a.sunCore, b.sunCore, t),
    sunAlpha: lerp(a.sunAlpha, b.sunAlpha, t),
    sunLift: lerp(a.sunLift, b.sunLift, t),
    sunX: lerp(a.sunX, b.sunX, t),
    moon: mixColor(a.moon, b.moon, t),
    moonAlpha: lerp(a.moonAlpha, b.moonAlpha, t),
    grid: lerp(a.grid, b.grid, t),
    neon: lerp(a.neon, b.neon, t),
  };
}
