/**
 * World time of day: four keyed palettes interpolated over a 12-minute cycle.
 * Ground textures are authored neutral, so the time of day mostly changes
 * tints and the camera grade. Buildings swap between their night and day art.
 */

export type DaylightVariant = 'night' | 'day';

export interface GroundPalette {
  road: number;
  sidewalk: number;
  plaza: number;
  grass: number;
  sand: number;
  water: number;
}

export interface LightingGrade {
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
  vignette: number;
}

export interface DaylightSample {
  variant: DaylightVariant;
  ground: GroundPalette;
  grade: LightingGrade;
  /** 0 = full day, 1 = deep night; applied as a screen overlay under the HUD. */
  darkness: number;
  /** 0 = lamps off, 1 = full night lighting (headlights, lamp pools). */
  lights: number;
  /** In-world time as `HH:MM`, e.g. `18:20`. */
  clock: string;
  /** Human-readable phase for the debug overlay, e.g. `SUNSET 18:40`. */
  label: string;
}

/** Full day/night cycle in seconds. A 90 s run advances it by ~12.5 %. */
export const CYCLE_SECONDS = 12 * 60;

/** Sunset matches the original art direction, so the world starts there. */
export const START_PHASE = 0.25;

interface Segment {
  ground: GroundPalette;
  grade: LightingGrade;
  darkness: number;
}

const DAY: Segment = {
  ground: {
    road: 0xb8b5c6,
    sidewalk: 0xc6c2cf,
    plaza: 0xdcd4ee,
    grass: 0xe4efd8,
    sand: 0xfff0d8,
    water: 0xd2f2fa,
  },
  grade: { brightness: 1.06, contrast: 0.03, saturation: 0.04, hue: 0, vignette: 0.08 },
  darkness: 0,
};

const SUNSET: Segment = {
  ground: {
    road: 0x8f89ad,
    sidewalk: 0x9a93b6,
    plaza: 0xc9bce8,
    grass: 0xc8d6c0,
    sand: 0xe0c8b4,
    water: 0xbfe4ec,
  },
  grade: { brightness: 1.03, contrast: 0.08, saturation: 0.12, hue: -3, vignette: 0.16 },
  darkness: 0.04,
};

const NIGHT: Segment = {
  ground: {
    road: 0x5c5a7a,
    sidewalk: 0x68647e,
    plaza: 0x8f84bc,
    grass: 0x7e9a7c,
    sand: 0xb49c88,
    water: 0x7fbccb,
  },
  grade: { brightness: 0.95, contrast: 0.12, saturation: 0.04, hue: 6, vignette: 0.22 },
  darkness: 0.24,
};

const DAWN: Segment = {
  ground: {
    road: 0x7d7a98,
    sidewalk: 0x8b87a2,
    plaza: 0xb4a9d2,
    grass: 0xabc2a2,
    sand: 0xd8c3ab,
    water: 0xa8d8e2,
  },
  grade: { brightness: 0.99, contrast: 0.07, saturation: 0.07, hue: -8, vignette: 0.14 },
  darkness: 0.12,
};

export const DEFAULT_GROUND = SUNSET.ground;

const KEYS = [
  { at: 0, segment: DAY },
  { at: 0.25, segment: SUNSET },
  { at: 0.5, segment: NIGHT },
  { at: 0.75, segment: DAWN },
  { at: 1, segment: DAY },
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

function mixGround(a: GroundPalette, b: GroundPalette, t: number): GroundPalette {
  return {
    road: mixColor(a.road, b.road, t),
    sidewalk: mixColor(a.sidewalk, b.sidewalk, t),
    plaza: mixColor(a.plaza, b.plaza, t),
    grass: mixColor(a.grass, b.grass, t),
    sand: mixColor(a.sand, b.sand, t),
    water: mixColor(a.water, b.water, t),
  };
}

function mixGrade(a: LightingGrade, b: LightingGrade, t: number): LightingGrade {
  return {
    brightness: lerp(a.brightness, b.brightness, t),
    contrast: lerp(a.contrast, b.contrast, t),
    saturation: lerp(a.saturation, b.saturation, t),
    hue: lerp(a.hue, b.hue, t),
    vignette: lerp(a.vignette, b.vignette, t),
  };
}

/**
 * Street lights run on their own schedule instead of following the palette
 * keyframes: they switch on in the evening and are almost gone before the
 * buildings swap back to day art at 05:17.
 */
export const LIGHTS_ON_PHASE = 5 / 24; // 17:00
export const LIGHTS_FULL_PHASE = 7 / 24; // 19:00
export const LIGHTS_DIM_PHASE = 15.5 / 24; // 03:30
export const LIGHTS_OFF_PHASE = 17.5 / 24; // 05:30

function lightsForPhase(p: number): number {
  if (p <= LIGHTS_ON_PHASE || p >= LIGHTS_OFF_PHASE) return 0;
  if (p < LIGHTS_FULL_PHASE) {
    return smooth((p - LIGHTS_ON_PHASE) / (LIGHTS_FULL_PHASE - LIGHTS_ON_PHASE));
  }
  if (p <= LIGHTS_DIM_PHASE) return 1;
  return 1 - smooth((p - LIGHTS_DIM_PHASE) / (LIGHTS_OFF_PHASE - LIGHTS_DIM_PHASE));
}

/** `phase` is 0..1; values outside wrap around the cycle. */
export function sampleDaylight(phase: number): DaylightSample {
  const p = ((phase % 1) + 1) % 1;

  let index = 0;
  while (index < KEYS.length - 2 && p > KEYS[index + 1]!.at) index++;
  const from = KEYS[index]!;
  const to = KEYS[index + 1]!;
  const span = to.at - from.at;
  const raw = span > 0 ? (p - from.at) / span : 0;
  const t = smooth(raw);

  // Day art is used while the scene is actually bright: full day plus dawn.
  // Sunset and night keep the neon version.
  const variant: DaylightVariant = p >= 0.2 && p < 0.72 ? 'night' : 'day';

  return {
    variant,
    ground: mixGround(from.segment.ground, to.segment.ground, t),
    grade: mixGrade(from.segment.grade, to.segment.grade, t),
    darkness: lerp(from.segment.darkness, to.segment.darkness, t),
    lights: lightsForPhase(p),
    clock: clockLabel(p),
    label: `${phaseName(p)} ${clockLabel(p)}`,
  };
}

export function phaseName(phase: number): string {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.2) return 'DAY';
  if (p < 0.45) return 'SUNSET';
  if (p < 0.72) return 'NIGHT';
  return 'DAWN';
}

/** 0 = noon, 0.25 = 18:00, 0.5 = midnight, 0.75 = 06:00. */
export function clockLabel(phase: number): string {
  const p = ((phase % 1) + 1) % 1;
  const totalMinutes = Math.round((p * 24 * 60 + 12 * 60) % (24 * 60));
  const hours = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
}
