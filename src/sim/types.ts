import type { PoliceKind, VehicleSpec, UpgradeLevels } from '../content/balance';
import type { RadioId } from '../content/radio';
import type { VisualKey } from '../content/visuals';
import type { Rng } from '../core/rng';
import type { City } from './city';

export interface VehicleState {
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  hp: number;
}

export interface SimInput {
  /** -1 = brake/reverse, +1 = throttle. */
  throttle: number;
  /** -1 = left, +1 = right. */
  steer: number;
  handbrake: boolean;
  /** Held while the nitro button/key is down. */
  nitro: boolean;
  /** Edge-triggered: true only on the frame the button was pressed. */
  throwPackage: boolean;
}

export type RunPhase = 'running' | 'wrecked' | 'busted' | 'timeup';

export interface RunStats {
  distance: number;
  deliveries: number;
  misses: number;
  bestCombo: number;
  styleDeliveries: number;
  maxStars: number;
}

export interface LaneTurn {
  fromX: number;
  fromY: number;
  fromAngle: number;
  toX: number;
  toY: number;
  toAngle: number;
  control1X: number;
  control1Y: number;
  control2X: number;
  control2Y: number;
  edge: number;
  s: number;
  progress: number;
  duration: number;
}

export interface TrafficCar {
  id: number;
  key: VisualKey;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  /** Current animated intersection turn, if any. */
  turn: LaneTurn | null;
  /** Next lane chosen before the junction; -1 when undecided. */
  pendingEdge: number;
  /** Forward speed along the lane, m/s. */
  speed: number;
  /** Current directed lane edge and distance along it. */
  edge: number;
  s: number;
  halfLength: number;
  halfWidth: number;
  mass: number;
}

export type PoliceMode = 'seek' | 'pursue' | 'ram' | 'block';

export interface PoliceCar {
  id: number;
  /** Standard, fast or heavy cruiser; drives speed and damage modifiers. */
  kind: PoliceKind;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  speed: number;
  mode: PoliceMode;
  /** Seconds after spawn during which the cop cannot damage the player. */
  spawnGrace: number;
  /** Frontal ram leaves the cruiser disabled for a short time. */
  stun: number;
  /** Current animated intersection turn, if any. */
  turn: LaneTurn | null;
  /** Next lane chosen before the junction; -1 when undecided. */
  pendingEdge: number;
  /** Once a cop starts direct pursuit, it never falls back to lane-following. */
  directChase: boolean;
  halfLength: number;
  halfWidth: number;
  mass: number;
  /** Current lane while driving towards the player. */
  edge: number;
  s: number;
  /** Lane graph node route towards the player, recomputed every second. */
  route: number[];
  routeTimer: number;
  /** True while the cop follows a lane, false during the final direct chase. */
  onLane: boolean;
}

export interface PackageState {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  target: number;
  /** Player speed at the moment of the throw, used for the Style Bonus. */
  throwSpeed: number;
}

export interface DeliveryState {
  /** Index into `city.targets`, -1 when waiting for the next target. */
  target: number;
  aimed: boolean;
  aimDistance: number;
  cooldown: number;
  nextTimer: number;
  packages: PackageState[];
  sinceDelivery: number;
}

export interface ThrowSpec {
  /** Maximum distance from the car to the balcony, meters. */
  range: number;
}

/** Per-run nitro tuning derived from permanent upgrades. */
export interface NitroSpec {
  /** Tank share spent per second while boosting. */
  drainPerSecond: number;
  /** Tank share restored per second after the regen delay. */
  regenPerSecond: number;
}

export type PickupKind = 'heart' | 'star' | 'nitro';

export interface Pickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  /** Seconds before the pickup fades away. */
  life: number;
  maxLife: number;
}

export interface StarChallenge {
  timer: number;
  duration: number;
}

export interface SimState {
  seed: number;
  time: number;
  phase: RunPhase;
  city: City;
  player: VehicleState;
  /** Permanent upgrade levels this run was started with. */
  upgrades: UpgradeLevels;
  /** Vehicle stats after upgrade levels and the active radio buff. */
  spec: VehicleSpec;
  throwSpec: ThrowSpec;
  /** Nitro drain/refill after the nitro upgrade branch. */
  nitroSpec: NitroSpec;
  /** Active tactical radio station (GDD §6); buffs are always on. */
  radio: RadioId;
  stats: RunStats;
  timer: number;
  cash: number;
  heat: number;
  stars: number;
  /** Global cruiser speed multiplier; 0.8 on touch/mobile devices. */
  policeSpeedScale: number;
  combo: number;
  /** Nitro reserve, 0..1. */
  nitro: number;
  /** Seconds before the reserve starts refilling. */
  nitroRegenWait: number;
  /** True while the boost is actually being spent this step. */
  nitroActive: boolean;
  /** Remaining time to earn the next order bonus, 0..10 s. */
  bonusTimer: number;
  /** Order-chain multiplier for the next chained delivery; 0 while locked. */
  bonusMultiplier: number;
  delivery: DeliveryState;
  traffic: TrafficCar[];
  police: PoliceCar[];
  pickups: Pickup[];
  /** Active clean-getaway challenge after collecting a star pickup. */
  starChallenge: StarChallenge | null;
  pickupTimer: number;
  rng: Rng;
  policeTimer: number;
  bustTimer: number;
  /** Timestamp of the last delivery, used by heat decay. */
  lastDeliveryAt: number;
}

export interface RunResult {
  reason: RunPhase;
  cash: number;
  deliveries: number;
  bestCombo: number;
  distance: number;
  duration: number;
  style: number;
  stars: number;
  record: boolean;
  wallet: number;
}
