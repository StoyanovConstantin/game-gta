/**
 * Every gameplay number lives here. Logic must not contain magic values.
 * Values are initial and tuned during M2/M4 playtests (see docs/GDD.md §12).
 */

import type { VisualKey } from './visuals';

export interface VehicleSpec {
  maxSpeed: number;
  accel: number;
  brake: number;
  reverseAccel: number;
  reverseMax: number;
  drag: number;
  roll: number;
  latGrip: number;
  wheelbase: number;
  maxSteer: number;
  maxSteerFast: number;
  mass: number;
  hp: number;
}

export const PLAYER_VEHICLE: VehicleSpec = {
  maxSpeed: 38, // m/s (≈137 km/h)
  accel: 11, // m/s²
  brake: 20, // m/s²
  reverseAccel: 6,
  reverseMax: 12,
  drag: 0.0065, // quadratic
  roll: 0.05, // linear
  latGrip: 5.5, // lateral damping, 1/s
  wheelbase: 2.7,
  maxSteer: 0.58, // rad at standstill
  maxSteerFast: 0.13, // rad at top speed
  mass: 1200,
  hp: 100,
};

/** Collision footprint of the player car, meters. */
export const CAR_BODY = {
  halfLength: 2.3,
  halfWidth: 0.95,
} as const;

export const COLLISION = {
  restitution: 0.22,
  friction: 0.16,
  minImpactSpeed: 3.5, // below this no damage
  /** Softened in M4.2; HP itself stays at 100 so upgrades keep their value. */
  damagePerSpeed: 0.8,
  iterations: 3,
  carRestitution: 0.25,
  carFriction: 0.12,
} as const;

export const CITY = {
  margin: 58,
  southInset: 150,
  avenueWidth: 16,
  streetWidth: 10,
  blockMin: 58,
  blockMax: 82,
  sidewalk: 3,
  beachInset: 120,
  waterInset: 52,
  parkedChance: 0.35,
  parkChance: 0.14,
  /** Chance that an intersection gets a stop sign on a free corner. */
  stopSignChance: 0.55,
  /** Minimum gap between small props, meters (≈20 px at the tile scale). */
  propClearance: 1.25,
} as const;

export const CAMERA_TUNING = {
  /** Visible world height in meters at rest; zoom adapts to the viewport. */
  viewportHeightMeters: 56,
  minZoom: 8,
  maxZoom: 26,
  speedZoomFactor: 0.78,
  followLambda: 8,
  zoomLambda: 5,
  lookaheadSeconds: 0.35,
  shakeDuration: 0.35,
} as const;

export const WORLD = {
  size: 1200, // meters
  defaultSeed: 1337,
  chunkSize: 64,
} as const;

export const RUN = {
  startTime: 45, // seconds
  timePerDelivery: 15,
  timeCap: 60,
  /** Rewarded second chance restores this much time. */
  reviveTime: 20,
  /** Pause between the final event and the result screen, seconds. */
  resultDelay: 1.2,
} as const;

export const DELIVERY = {
  /** Maximum throw distance, meters (−25 % from the M4 value). Upgrades extend it. */
  throwRange: 16.5,
  /** Each delivery in the run shortens the allowed throw distance. */
  rangeDecayPerDelivery: 0.45,
  /** The throw distance never drops below this, meters. */
  rangeMin: 10,
  cooldown: 0.6,
  missCooldown: 1.5,
  /** Soft hit radius around the balcony centre, meters. */
  hitRadius: 2.2,
  hitHeight: 1.8,
  targetHeightMin: 6,
  targetHeightMax: 18,
  targetChance: 0.55,
  /** Delay before the next target appears after a hit, seconds. */
  nextDelay: 0.8,
  /** First balcony of a run; +20 % over the old 90/260 m. */
  firstMinDistance: 108,
  firstMaxDistance: 312,
  /** Next balconies; +20 % over the old 70/320 m. */
  nextMinDistance: 84,
  nextMaxDistance: 384,
  /** Every delivered package pushes the next balcony farther away. */
  nextMinGrowth: 4,
  nextMaxGrowth: 9,
  /** Cap on the per-delivery distance growth, metres. */
  nextGrowthCap: 220,
  /** Horizontal speed used to solve the lob trajectory, m/s. */
  arcSpeed: 24,
  gravity: 22,
  startHeight: 1.2,
  /** Balcony sticks out of the facade by this much, meters. */
  balconyOffset: 0.9,
  maxPackages: 6,
  /** Fraction of max HP restored by a delivery, plus a combo bonus. */
  healBase: 0.04,
  healPerCombo: 0.015,
  healCap: 0.12,
} as const;

/**
 * Player nitro: 2.5 s of full boost, ~8.3 s to refill from empty. The effective
 * top speed is `spec.maxSpeed × 1.35`, acceleration ×1.55.
 */
export const NITRO = {
  capacity: 1,
  /** Full tank drains in 2.5 s. */
  drainPerSecond: 0.4,
  /** Empty tank refills in ~8.3 s after the delay (slower than M4.4). */
  regenPerSecond: 0.12,
  /** Pause before regeneration starts, seconds. */
  regenDelay: 1,
  speedMultiplier: 1.35,
  accelMultiplier: 1.55,
  /** Keep a small reserve so the button does not flicker at 0. */
  minActivate: 0.03,
} as const;

/** Off-road surfaces slow the player and police down; asphalt roads do not. */
export const SURFACE = {
  offRoadSpeed: 0.7,
  offRoadAccel: 0.65,
  /** Treat the car as on-road when its centre is within this margin of a lane. */
  roadMargin: 0.6,
} as const;

/** Hearts, nitro canisters and wanted-star pickups scattered on the road network. */
export const PICKUP = {
  maxActive: 3,
  /** First pickup appears after this delay, seconds. */
  initialDelay: 7,
  spawnMin: 14,
  spawnMax: 26,
  lifeMin: 26,
  lifeMax: 38,
  radius: 3.2,
  minDistance: 45,
  maxDistance: 240,
  /** Heart restores this share of max HP. */
  heartHeal: 0.3,
  /** Nitro canister restores this share of the tank. */
  nitroRefill: 0.6,
  /** Chance that a spawned pickup is a nitro canister when the tank is not full. */
  nitroChance: 0.38,
  /** Chance that a spawned pickup is a wanted star (when the player is wanted). */
  starChance: 0.32,
  /** Clean-getaway window after collecting a star, seconds. */
  starWindowMin: 10,
  starWindowMax: 15,
} as const;

export const SCORING = {
  cashPerDelivery: 50,
  styleSpeed: 27, // m/s to earn the Style Bonus
  styleBonus: 1.5,
  /** Window after a delivery to chain the next order bonus, seconds. */
  orderBonusWindow: 10,
  /** Each chained delivery raises the bonus multiplier by this much. */
  orderBonusStep: 0.25,
  /** Bonus multiplier cap: 0.25 increments up to ×1.5. */
  orderBonusMax: 1.5,
  /** The first delivery starts the bar at ×0; the label stays hidden. */
  orderBonusStart: 0,
} as const;

export const WANTED = {
  maxHeat: 80,
  /** 4 heat per delivery gives the requested star schedule without fractions. */
  heatPerDelivery: 4,
  /** Slow burn: losing a whole star takes tens of seconds. 0.52 is ~15 % slower than 0.6. */
  decayPerSecond: 0.52,
  decayDelay: 8,
  /** A cop this close (visible on screen) freezes heat decay. */
  decayCopDistance: 90,
  /**
   * Six wanted levels, tuned to deliveries:
   * 2 → 1★, 5 → 2★, 8 → 3★, 12 → 4★, 16 → 5★, 20 → 6★.
   */
  thresholds: [8, 20, 32, 48, 64, 80] as const,
} as const;

export const TRAFFIC = {
  count: 14,
  laneSpeedMajor: 16,
  laneSpeedMinor: 11,
  minGap: 2.4,
  headway: 1.1,
  accel: 4.5,
  decel: 3.2,
  /** A car farther than this from the player is recycled closer (+10 %). */
  recycleDistance: 264,
  spawnMin: 44,
  spawnMax: 187,
  junctionSlowdown: 8,
  junctionFactor: 0.55,
  /** Start the turn this many metres before the junction. */
  turnLookahead: 9,
  /** Finish the turn at the far side of the junction, on the new lane. */
  turnExitOffset: 8,
  mass: 1000,
  damageScale: 0.85,
  spawnClearance: 9,
} as const;

export const POLICE = {
  /** Six wanted levels + one extra cruiser. */
  extraCars: 1,
  maxCars: 7,
  spawnDistanceMin: 72,
  spawnDistanceMax: 154,
  spawnCooldown: 3.5,
  /** +20 % over the previous 304: cops keep pursuing outside the camera view. */
  despawnDistance: 365,
  /** Beyond this a cruiser is recycled to a fresh lane slot near the player. */
  recycleDistance: 210,
  maxSpeed: 29,
  /** Smooth linear ramp: slower acceleration and braking than the player. */
  accel: 9,
  brake: 12,
  turnRate: 2.0,
  seekDistance: 30,
  ramDistance: 14,
  /** Distance at which a cop leaves the lane graph and chases directly (+15 %). */
  directRange: 39,
  laneSpeedMajor: 23,
  laneSpeedMinor: 18,
  routeInterval: 0.9,
  laneSlowdown: 0.62,
  /** Chase turns start before the junction, same as NPC traffic. */
  turnLookahead: 9,
  turnExitOffset: 8,
  /** Centre-to-centre: cars are ~4.8 m long, so 8 m reads as a bumper pin. */
  bustRadius: 8,
  bustSpeed: 1.5,
  bustHold: 3,
  damageMultiplier: 1.5,
  spawnGrace: 1.2,
  halfLength: 2.4,
  halfWidth: 1.0,
  mass: 1500,
  /** Frontal player-to-cop hit: no HP damage, cop is stunned and heat rises. */
  headOnStun: 1.1,
  headOnHeat: 5,
  /** Global +15 % cruiser speed on top of the wanted-level multiplier. */
  speedBoost: 1.15,
  /**
   * Speed multiplier by wanted level. 1★ got +15 % (0.82 → 0.94); 2★ was nudged
   * to 0.96 so the first two tiers stay ordered.
   */
  speedByStars: [1, 0.94, 0.96, 1, 1.08, 1.16, 1.25] as readonly number[],
  /** Touch devices run the whole fleet this much slower (mobile difficulty). */
  mobileSpeedScale: 0.8,
  /** In a close ram the cop aims a little above the player's speed, then passes. */
  ramOvershoot: 4,
  /** Keep this gap in block mode instead of gluing to the bumper. */
  blockDistance: 9,
} as const;

/** Cruiser variants: the same body and handling, different pressure. */
export type PoliceKind = 'standard' | 'speed' | 'heavy';

export interface PoliceKindStats {
  /** Movement multiplier relative to a standard cruiser at the same stars. */
  speed: number;
  /** Absolute top speed in m/s; when set, the variant ignores star scaling. */
  fixedSpeed?: number;
  /** Damage multiplier on top of `POLICE.damageMultiplier`. */
  damage: number;
}

export const POLICE_KINDS: Record<PoliceKind, PoliceKindStats> = {
  standard: { speed: 1, damage: 1 },
  /**
   * Fast cruiser: always 42 m/s, no star scaling. That is the ceiling of the
   * ordinary curve (6★ ≈ 41.7 m/s), so the variant stays relevant at every
   * level, yet remains below the player's 47.5 m/s radio and 51.3 m/s nitro top.
   */
  speed: { speed: 1, fixedSpeed: 42, damage: 1 },
  /** Normal speed, +20 % damage. */
  heavy: { speed: 1, damage: 1.2 },
};

/** Allowed cruiser variants per wanted level (index = stars). */
export const POLICE_MIX: readonly (readonly PoliceKind[])[] = [
  ['standard'],
  ['standard'],
  ['standard'],
  ['standard', 'speed'],
  ['standard', 'speed'],
  ['standard', 'speed', 'heavy'],
  ['standard', 'speed', 'heavy'],
];

export type UpgradeKey =
  | 'engine'
  | 'tires'
  | 'armor'
  | 'throw'
  | 'nitro'
  | 'minimap';

export interface UpgradeLevels {
  engine: number;
  tires: number;
  armor: number;
  throw: number;
  nitro: number;
  minimap: number;
}

export const UPGRADE_KEYS: readonly UpgradeKey[] = [
  'engine',
  'tires',
  'armor',
  'throw',
  'nitro',
  'minimap',
];

export const MAX_UPGRADE_LEVEL = 5;

export const UPGRADES = {
  engine: {
    perLevel: 0.06,
    prices: [150, 500, 1500, 2500, 5000] as readonly number[],
  },
  tires: {
    perLevel: 0.08,
    prices: [150, 500, 1500, 2500, 5000] as readonly number[],
  },
  armor: {
    perLevel: 20,
    prices: [150, 500, 1500, 2500, 5000] as readonly number[],
  },
  throw: {
    perLevel: 0.08,
    prices: [150, 500, 1500, 2500, 5000] as readonly number[],
  },
  /** Longer boost and faster refill at the same tank size. */
  nitro: {
    perLevel: 0.1,
    prices: [150, 500, 1500, 2500, 5000] as readonly number[],
  },
  /** Wider minimap view around the player. */
  minimap: {
    perLevel: 0.1,
    prices: [150, 500, 1500, 2500, 5000] as readonly number[],
  },
} as const;

/** Minimap world window; each upgrade level widens it by `perLevel`. */
export const MINIMAP = {
  viewMeters: 380,
  perLevel: 0.1,
} as const;

export interface PropBreakRule {
  /** Share of the car's speed kept after smashing this prop (0..1). */
  slow: number;
  /** Half-size of the prop's destructible footprint, meters. */
  hitHalf: number;
  /** Debris particles spawned on a break. */
  debris: number;
  /** Camera shake strength. */
  shake: number;
}

/** Smashable street furniture. Anything not listed here stays decorative. */
export const PROP_BREAK: Partial<Record<VisualKey, PropBreakRule>> = {
  'prp.palm.a': { slow: 0.55, hitHalf: 0.75, debris: 16, shake: 6 },
  'prp.palm.b': { slow: 0.58, hitHalf: 0.8, debris: 18, shake: 6 },
  'prp.palm.c': { slow: 0.52, hitHalf: 0.92, debris: 20, shake: 7 },
  'prp.light.a': { slow: 0.8, hitHalf: 0.45, debris: 10, shake: 4 },
  'prp.planter': { slow: 0.65, hitHalf: 1.05, debris: 12, shake: 4 },
  'prp.trafficlight.a': { slow: 0.75, hitHalf: 0.5, debris: 14, shake: 5 },
  'prp.stopsign.a': { slow: 0.85, hitHalf: 0.55, debris: 10, shake: 3 },
  'prp.bin.a': { slow: 0.9, hitHalf: 0.55, debris: 10, shake: 3 },
  'prp.roadsign.a': { slow: 0.9, hitHalf: 0.5, debris: 10, shake: 3 },
  'prp.roadsign.b': { slow: 0.9, hitHalf: 0.5, debris: 10, shake: 3 },
};

/** Below this speed the car nudges a prop instead of breaking it. */
export const PROP_BREAK_MIN_SPEED = 2.5;

export const DEFAULT_UPGRADES: UpgradeLevels = {
  engine: 0,
  tires: 0,
  armor: 0,
  throw: 0,
  nitro: 0,
  minimap: 0,
};
