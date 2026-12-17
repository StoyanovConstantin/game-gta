/**
 * Visual manifest: every drawable thing in the game has a stable key, a mock
 * definition (procedural placeholder) and, later, a real atlas frame.
 * See docs/ASSET-CONTRACT.md — the key names here are the contract.
 */

import type { PoliceKind } from './balance';

export type VisualKind = 'vehicle' | 'building' | 'prop' | 'target' | 'ground' | 'fx';
export type SpriteAnchor = 'center' | 'base';
export type MockStyle =
  | 'box'
  | 'flat'
  | 'orb'
  | 'pillar'
  | 'palm'
  | 'signal'
  | 'stop'
  | 'heart'
  | 'star'
  | 'nitro';

export interface VisualSize {
  /** Width along X, meters. */
  w: number;
  /** Depth along Y, meters. */
  d: number;
  /** Height, meters. */
  h: number;
}

export interface MockSpec {
  base: number;
  top: number;
  accent: number;
  style: MockStyle;
}

export interface RealSpec {
  /** Texture key: an atlas key or a standalone image key. Defaults to the night variant. */
  atlas: string;
  /** Optional daylight variant of the same building. */
  dayAtlas?: string;
  /** Frame inside the atlas; omit for a standalone image. */
  frame?: string;
  /** Extra rotation added to the entity angle, radians. Use +π/2 for +Y-up art. */
  rotation?: number;
  /** Display width/height override in world meters for flat top-down art. */
  width?: number;
  height?: number;
  /** Normalized vertical pivot (0 = top, 1 = bottom) when the art has padding. */
  originY?: number;
}

export interface VisualDef {
  kind: VisualKind;
  size: VisualSize;
  /** Placeholder render resolution. Real assets use their own (see contract). */
  pxPerMeter: number;
  anchor: SpriteAnchor;
  dirs?: number;
  mock: MockSpec;
  real?: RealSpec;
}

export const VISUALS = {
  // --- vehicles -----------------------------------------------------------
  'veh.player': {
    kind: 'vehicle',
    size: { w: 4.6, d: 1.9, h: 1.45 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0xc98a12, top: 0xffd9a0, accent: 0xff2a85, style: 'box' },
    /**
     * Flat top-down sprite facing +Y in the art. Game +Y points south, so the
     * engine adds +90° to face east at angle 0.
     */
    real: {
      atlas: 'veh.player',
      rotation: Math.PI / 2,
      width: 2.28,
      height: 4.6,
    },
  },
  'veh.player.sunset': {
    kind: 'vehicle',
    size: { w: 4.6, d: 1.9, h: 1.45 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0xc23a1a, top: 0xff7b00, accent: 0xffd9a0, style: 'box' },
    real: {
      atlas: 'veh.player.sunset',
      rotation: Math.PI / 2,
      width: 2.28,
      height: 4.6,
    },
  },
  'veh.player.neon': {
    kind: 'vehicle',
    size: { w: 4.6, d: 1.9, h: 1.45 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0x0d6f8a, top: 0x00f0ff, accent: 0xff2a85, style: 'box' },
    real: {
      atlas: 'veh.player.neon',
      rotation: Math.PI / 2,
      width: 2.28,
      height: 4.6,
    },
  },
  'veh.player.midnight': {
    kind: 'vehicle',
    size: { w: 4.6, d: 1.9, h: 1.45 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0x171028, top: 0x4a2a6b, accent: 0x39ff88, style: 'box' },
    real: {
      atlas: 'veh.player.midnight',
      rotation: Math.PI / 2,
      width: 2.28,
      height: 4.6,
    },
  },
  'veh.sedan.a': {
    kind: 'vehicle',
    size: { w: 4.6, d: 1.9, h: 1.45 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0xb81b5c, top: 0xff2a85, accent: 0x00f0ff, style: 'box' },
    real: {
      atlas: 'veh.sedan.a',
      rotation: Math.PI / 2,
      width: 2.28,
      height: 4.6,
    },
  },
  'veh.hatch.b': {
    kind: 'vehicle',
    size: { w: 4.6, d: 1.9, h: 1.5 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0x0d7f96, top: 0x00f0ff, accent: 0xff2a85, style: 'box' },
    real: {
      atlas: 'veh.hatch.b',
      rotation: Math.PI / 2,
      width: 2.28,
      height: 4.6,
    },
  },
  'veh.sedan.b': {
    kind: 'vehicle',
    size: { w: 4.6, d: 1.9, h: 1.45 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0x1b4f8a, top: 0x2a7bff, accent: 0xffd9a0, style: 'box' },
    real: {
      atlas: 'veh.sedan.b',
      rotation: Math.PI / 2,
      width: 2.28,
      height: 4.6,
    },
  },
  'veh.hatch.a': {
    kind: 'vehicle',
    size: { w: 4.1, d: 1.8, h: 1.5 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0xb35a13, top: 0xff9b3d, accent: 0xffe9c4, style: 'box' },
    real: {
      atlas: 'veh.hatch.a',
      rotation: Math.PI / 2,
      width: 2.19,
      height: 4.09,
    },
  },
  'veh.suv.a': {
    kind: 'vehicle',
    size: { w: 5.0, d: 2.05, h: 1.75 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0x2a4a2a, top: 0x3f7a3f, accent: 0xffd9a0, style: 'box' },
    real: {
      atlas: 'veh.suv.a',
      rotation: Math.PI / 2,
      width: 2.28,
      height: 4.6,
    },
  },
  'veh.van.a': {
    kind: 'vehicle',
    size: { w: 5.2, d: 2.0, h: 1.9 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0x4a3a6a, top: 0x7a5ab0, accent: 0x00f0ff, style: 'box' },
    real: {
      atlas: 'veh.van.a',
      rotation: Math.PI / 2,
      width: 2.28,
      height: 4.6,
    },
  },
  'veh.police': {
    kind: 'vehicle',
    size: { w: 4.8, d: 1.95, h: 1.5 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0x2a2a3a, top: 0x5a5a7a, accent: 0x2a7bff, style: 'box' },
    real: {
      atlas: 'veh.police',
      rotation: Math.PI / 2,
      width: 2.34,
      height: 4.81,
    },
  },
  /** Fast interceptor: white/cyan livery, fixed 42 m/s regardless of stars. */
  'veh.police.speed': {
    kind: 'vehicle',
    size: { w: 4.8, d: 1.95, h: 1.45 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0xc9d2e6, top: 0xf2f7ff, accent: 0x00f0ff, style: 'box' },
    real: {
      atlas: 'veh.police.speed',
      rotation: Math.PI / 2,
      width: 2.34,
      height: 4.81,
    },
  },
  /** Heavy unit: dark assault body with a red accent, 20 % more damage. */
  'veh.police.heavy': {
    kind: 'vehicle',
    size: { w: 4.9, d: 2.0, h: 1.85 },
    pxPerMeter: 32,
    anchor: 'center',
    dirs: 8,
    mock: { base: 0x14141c, top: 0x333346, accent: 0xff3b30, style: 'box' },
    real: {
      atlas: 'veh.police.heavy',
      rotation: Math.PI / 2,
      width: 2.4,
      height: 4.9,
    },
  },

  // --- Sunset Strip -------------------------------------------------------
  'bld.strip.artdeco': {
    kind: 'building',
    size: { w: 22, d: 16, h: 20 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x2c1a45, top: 0x4a2a6b, accent: 0xff2a85, style: 'box' },
    real: { atlas: 'bld.strip.artdeco.night', dayAtlas: 'bld.strip.artdeco.day' },
  },
  'bld.strip.hotel': {
    kind: 'building',
    size: { w: 26, d: 18, h: 26 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x241638, top: 0x3b2358, accent: 0x00f0ff, style: 'box' },
    real: { atlas: 'bld.strip.hotel.night', dayAtlas: 'bld.strip.hotel.day' },
  },
  'bld.strip.cafe': {
    kind: 'building',
    size: { w: 16, d: 14, h: 9 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x3a1f2f, top: 0x5c2f47, accent: 0xff7b00, style: 'box' },
    real: { atlas: 'bld.strip.cafe.night', dayAtlas: 'bld.strip.cafe.day' },
  },
  'bld.strip.shop': {
    kind: 'building',
    size: { w: 18, d: 14, h: 12 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x2a1f3a, top: 0x46305c, accent: 0xffd9a0, style: 'box' },
    real: { atlas: 'bld.strip.shop.night', dayAtlas: 'bld.strip.shop.day' },
  },

  // --- Neon Docks ---------------------------------------------------------
  'bld.docks.warehouse': {
    kind: 'building',
    size: { w: 28, d: 18, h: 12 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x1b2a33, top: 0x2d4a57, accent: 0x00f0ff, style: 'box' },
    real: { atlas: 'bld.docks.warehouse.night', dayAtlas: 'bld.docks.warehouse.day' },
  },
  'bld.docks.crane': {
    kind: 'building',
    size: { w: 16, d: 16, h: 28 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x233240, top: 0x355265, accent: 0xff2a85, style: 'box' },
    real: { atlas: 'bld.docks.crane.night', dayAtlas: 'bld.docks.crane.day' },
  },
  'bld.docks.office': {
    kind: 'building',
    size: { w: 20, d: 16, h: 18 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x1c2333, top: 0x2f3a52, accent: 0x39ff88, style: 'box' },
    real: { atlas: 'bld.docks.office.night', dayAtlas: 'bld.docks.office.day' },
  },
  'bld.docks.depot': {
    kind: 'building',
    size: { w: 24, d: 16, h: 10 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x2a2433, top: 0x423a52, accent: 0xff7b00, style: 'box' },
    // 352×340 sprite: keep the native 352:340 ratio at the 24 m footprint.
    real: {
      atlas: 'bld.docks.depot.night',
      dayAtlas: 'bld.docks.depot.day',
      width: 24,
      height: 23.18,
    },
  },

  // --- Palm Heights -------------------------------------------------------
  'bld.heights.tower': {
    kind: 'building',
    size: { w: 20, d: 18, h: 30 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x33243a, top: 0x4f3a5a, accent: 0xffd9a0, style: 'box' },
    real: { atlas: 'bld.heights.tower.night', dayAtlas: 'bld.heights.tower.day' },
  },
  'bld.heights.condo': {
    kind: 'building',
    size: { w: 22, d: 16, h: 18 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x2e2635, top: 0x483c52, accent: 0x39ff88, style: 'box' },
    real: { atlas: 'bld.heights.condo.night', dayAtlas: 'bld.heights.condo.day' },
  },
  'bld.heights.pool': {
    kind: 'building',
    size: { w: 18, d: 14, h: 8 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x2b3340, top: 0x445061, accent: 0x00f0ff, style: 'box' },
    real: { atlas: 'bld.heights.pool.night', dayAtlas: 'bld.heights.pool.day' },
  },
  'bld.heights.mall': {
    kind: 'building',
    size: { w: 26, d: 20, h: 14 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x3a2b33, top: 0x5a4450, accent: 0xff7b00, style: 'box' },
    real: { atlas: 'bld.heights.mall.night', dayAtlas: 'bld.heights.mall.day' },
  },

  // --- landmarks (one-off city silhouettes, shared global pool) -----------
  'lm.strip.tower': {
    kind: 'building',
    size: { w: 24, d: 20, h: 46 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x35204f, top: 0x543269, accent: 0xff2a85, style: 'box' },
    real: { atlas: 'lm.strip.tower.night', dayAtlas: 'lm.strip.tower.day' },
  },
  'lm.strip.theatre': {
    kind: 'building',
    size: { w: 32, d: 20, h: 18 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x3a1a33, top: 0x662c50, accent: 0xffd9a0, style: 'box' },
    real: { atlas: 'lm.strip.theatre.night', dayAtlas: 'lm.strip.theatre.day' },
  },
  'lm.docks.crane': {
    kind: 'building',
    size: { w: 20, d: 20, h: 46 },
    pxPerMeter: 16,
    anchor: 'base',
    mock: { base: 0x22313d, top: 0x355265, accent: 0x00f0ff, style: 'box' },
    real: { atlas: 'lm.docks.crane.night', dayAtlas: 'lm.docks.crane.day' },
  },

  // --- props --------------------------------------------------------------
  'prp.palm.a': {
    kind: 'prop',
    size: { w: 4, d: 4, h: 9 },
    pxPerMeter: 32,
    anchor: 'base',
    mock: { base: 0x6b4a2a, top: 0x2f8f5a, accent: 0x8fe3a8, style: 'pillar' },
    real: { atlas: 'prp.palm.a', originY: 0.95 },
  },
  /** Tall, slim palm with a cyan rim. */
  'prp.palm.b': {
    kind: 'prop',
    size: { w: 4.2, d: 4.2, h: 12 },
    pxPerMeter: 32,
    anchor: 'base',
    mock: { base: 0x73502e, top: 0x2a7d63, accent: 0x9df7ff, style: 'palm' },
    real: { atlas: 'prp.palm.b' },
  },
  /** Short, broad palm with a warm crown. */
  'prp.palm.c': {
    kind: 'prop',
    size: { w: 5.2, d: 5.2, h: 7 },
    pxPerMeter: 32,
    anchor: 'base',
    mock: { base: 0x5a3a2a, top: 0x3f9a5f, accent: 0xffd9a0, style: 'palm' },
    real: { atlas: 'prp.palm.c' },
  },
  'prp.light.a': {
    kind: 'prop',
    size: { w: 0.9, d: 0.9, h: 7 },
    pxPerMeter: 32,
    anchor: 'base',
    mock: { base: 0x3a3a4a, top: 0xffd9a0, accent: 0xffd9a0, style: 'pillar' },
    real: { atlas: 'prp.light.a' },
  },
  'prp.planter': {
    kind: 'prop',
    size: { w: 2.4, d: 2.4, h: 1.2 },
    pxPerMeter: 32,
    anchor: 'base',
    mock: { base: 0x4a3a2a, top: 0x2f8f5a, accent: 0x8fe3a8, style: 'pillar' },
    real: { atlas: 'prp.planter' },
  },
  'prp.bin.a': {
    kind: 'prop',
    size: { w: 1.1, d: 1.1, h: 1.5 },
    pxPerMeter: 32,
    anchor: 'base',
    mock: { base: 0x263340, top: 0x3f5a68, accent: 0x39ff88, style: 'box' },
    real: { atlas: 'prp.bin.a' },
  },
  'prp.trafficlight.a': {
    kind: 'prop',
    size: { w: 1.1, d: 1.1, h: 6.4 },
    pxPerMeter: 32,
    anchor: 'base',
    mock: { base: 0x24243a, top: 0x3b3b55, accent: 0xff3b30, style: 'signal' },
    real: { atlas: 'prp.trafficlight.a' },
  },
  'prp.stopsign.a': {
    kind: 'prop',
    size: { w: 1.2, d: 0.7, h: 3.6 },
    pxPerMeter: 32,
    anchor: 'base',
    mock: { base: 0x34343f, top: 0xd21f2c, accent: 0xffe9c4, style: 'stop' },
    real: { atlas: 'prp.stopsign.a' },
  },
  'prp.roadsign.a': {
    kind: 'prop',
    size: { w: 1.2, d: 0.5, h: 2.6 },
    pxPerMeter: 32,
    anchor: 'base',
    mock: { base: 0x3a3a4a, top: 0x4a4a5a, accent: 0xff2a85, style: 'box' },
    real: { atlas: 'prp.roadsign.a' },
  },
  'prp.roadsign.b': {
    kind: 'prop',
    size: { w: 1.2, d: 0.5, h: 2.6 },
    pxPerMeter: 32,
    anchor: 'base',
    mock: { base: 0x3a3a4a, top: 0x4a4a5a, accent: 0x00f0ff, style: 'box' },
    real: { atlas: 'prp.roadsign.b' },
  },
  'prp.barrier.a': {
    kind: 'prop',
    size: { w: 4.2, d: 1.2, h: 1.1 },
    pxPerMeter: 32,
    anchor: 'base',
    mock: { base: 0x4a4a56, top: 0x6a6a78, accent: 0xff7b00, style: 'box' },
    real: { atlas: 'prp.barrier.a' },
  },

  // --- ground tiles (8 m module) -----------------------------------------
  'gnd.road.asphalt': {
    kind: 'ground',
    size: { w: 8, d: 8, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x231d33, top: 0x2a2340, accent: 0xffd9a0, style: 'flat' },
    real: { atlas: 'gnd.road.asphalt' },
  },
  'gnd.road.straight': {
    kind: 'ground',
    size: { w: 8, d: 8, h: 0 },
    pxPerMeter: 16,
    anchor: 'center',
    mock: { base: 0x231d33, top: 0x2a2340, accent: 0xffd9a0, style: 'flat' },
    real: { atlas: 'gnd.road.straight' },
  },
  'gnd.road.corner': {
    kind: 'ground',
    size: { w: 8, d: 8, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x231d33, top: 0x2a2340, accent: 0xff2a85, style: 'flat' },
    real: { atlas: 'gnd.road.corner' },
  },
  'gnd.road.cross': {
    kind: 'ground',
    size: { w: 8, d: 8, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x231d33, top: 0x2a2340, accent: 0x00f0ff, style: 'flat' },
    real: { atlas: 'gnd.road.cross' },
  },
  'gnd.road.crosswalk': {
    kind: 'ground',
    size: { w: 8, d: 8, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x231d33, top: 0x2a2340, accent: 0xffd9a0, style: 'flat' },
    real: { atlas: 'gnd.road.crosswalk' },
  },
  'gnd.sidewalk': {
    kind: 'ground',
    size: { w: 8, d: 8, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x2f2a3d, top: 0x3b3549, accent: 0x4a4360, style: 'flat' },
    real: { atlas: 'gnd.sidewalk' },
  },
  'gnd.plaza': {
    kind: 'ground',
    size: { w: 8, d: 8, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x241d36, top: 0x2c2442, accent: 0xff2a85, style: 'flat' },
    real: { atlas: 'gnd.plaza' },
  },
  'gnd.grass': {
    kind: 'ground',
    size: { w: 8, d: 8, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x1c3524, top: 0x24502f, accent: 0x39ff88, style: 'flat' },
    real: { atlas: 'gnd.grass' },
  },
  'gnd.sand': {
    kind: 'ground',
    size: { w: 8, d: 8, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x7a5c3a, top: 0x9a7a50, accent: 0xffd9a0, style: 'flat' },
    real: { atlas: 'gnd.sand' },
  },
  'gnd.water': {
    kind: 'ground',
    size: { w: 8, d: 8, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x0a2b3a, top: 0x0f4f63, accent: 0x00f0ff, style: 'flat' },
    real: { atlas: 'gnd.water' },
  },
  'gnd.foam': {
    kind: 'ground',
    size: { w: 8, d: 2, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0xe6fdff, top: 0xffffff, accent: 0xc8f6ff, style: 'flat' },
    real: { atlas: 'gnd.foam' },
  },
  'gnd.beachEdge': {
    kind: 'ground',
    size: { w: 8, d: 4, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x1a5430, top: 0x2a7a44, accent: 0xe0c8b4, style: 'flat' },
    real: { atlas: 'gnd.beachEdge' },
  },
  'gnd.roadVerge.n': {
    kind: 'ground',
    size: { w: 8, d: 2, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x1a5430, top: 0xc8a7a9, accent: 0xe0c8b4, style: 'flat' },
    real: { atlas: 'gnd.roadVerge.n' },
  },
  'gnd.roadVerge.s': {
    kind: 'ground',
    size: { w: 8, d: 2, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x1a5430, top: 0xc8a7a9, accent: 0xe0c8b4, style: 'flat' },
    real: { atlas: 'gnd.roadVerge.s' },
  },
  'gnd.roadVerge.e': {
    kind: 'ground',
    size: { w: 2, d: 8, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x1a5430, top: 0xc8a7a9, accent: 0xe0c8b4, style: 'flat' },
    real: { atlas: 'gnd.roadVerge.e' },
  },
  'gnd.roadVerge.w': {
    kind: 'ground',
    size: { w: 2, d: 8, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x1a5430, top: 0xc8a7a9, accent: 0xe0c8b4, style: 'flat' },
    real: { atlas: 'gnd.roadVerge.w' },
  },

  // --- fx -----------------------------------------------------------------
  'fx.package': {
    kind: 'fx',
    size: { w: 0.6, d: 0.6, h: 0.6 },
    pxPerMeter: 64,
    anchor: 'center',
    mock: { base: 0xffb347, top: 0xffd9a0, accent: 0xff2a85, style: 'box' },
  },
  'fx.glow': {
    kind: 'fx',
    size: { w: 4, d: 4, h: 0 },
    pxPerMeter: 32,
    anchor: 'center',
    mock: { base: 0x00f0ff, top: 0x00f0ff, accent: 0x00f0ff, style: 'orb' },
  },
  'fx.heart': {
    kind: 'fx',
    size: { w: 1.7, d: 1.7, h: 1.7 },
    pxPerMeter: 48,
    anchor: 'center',
    mock: { base: 0xff2a85, top: 0xff7b9c, accent: 0xffd9e6, style: 'heart' },
  },
  'fx.nitro': {
    kind: 'fx',
    size: { w: 1.7, d: 1.7, h: 1.7 },
    pxPerMeter: 48,
    anchor: 'center',
    mock: { base: 0x0d6f8a, top: 0x77ffdd, accent: 0x00f0ff, style: 'nitro' },
  },
  'fx.star': {
    kind: 'fx',
    size: { w: 1.8, d: 1.8, h: 1.8 },
    pxPerMeter: 48,
    anchor: 'center',
    mock: { base: 0xffd9a0, top: 0xffe9c4, accent: 0xff7b00, style: 'star' },
  },
} as const satisfies Record<string, VisualDef>;

export type VisualKey = keyof typeof VISUALS;

/** NPC paint jobs that can appear in traffic and parked on the street. */
export const NPC_VEHICLE_KEYS = [
  'veh.sedan.a',
  'veh.sedan.b',
  'veh.hatch.a',
  'veh.hatch.b',
  'veh.suv.a',
  'veh.van.a',
] as const satisfies readonly VisualKey[];

export const VISUAL_KEYS = Object.keys(VISUALS) as VisualKey[];

/** Regular city buildings. Every district draws from this shared pool. */
export const CITY_BUILDING_KEYS = [
  'bld.strip.artdeco',
  'bld.strip.hotel',
  'bld.strip.cafe',
  'bld.strip.shop',
  'bld.docks.warehouse',
  'bld.docks.crane',
  'bld.docks.office',
  'bld.docks.depot',
  'bld.heights.tower',
  'bld.heights.condo',
  'bld.heights.pool',
  'bld.heights.mall',
] as const satisfies readonly VisualKey[];

/** Shared landmark pool; each type is reused evenly across all districts. */
export const LANDMARK_KEYS = [
  'lm.strip.tower',
  'lm.strip.theatre',
  'lm.docks.crane',
] as const satisfies readonly VisualKey[];

/** All palm variants used by the street, park and forest generators. */
export const PALM_KEYS = ['prp.palm.a', 'prp.palm.b', 'prp.palm.c'] as const satisfies readonly VisualKey[];

/** Street furniture allowed around landmarks, independent of the district. */
export const STREET_PROP_KEYS = [
  'prp.planter',
  'prp.bin.a',
  'prp.light.a',
  'prp.roadsign.a',
  'prp.roadsign.b',
  ...PALM_KEYS,
] as const satisfies readonly VisualKey[];

/** Regular building rows draw from the same pool in every district. */
export const ALL_BUILDING_KEYS = [
  ...CITY_BUILDING_KEYS,
  ...LANDMARK_KEYS,
] as const satisfies readonly VisualKey[];

export function isPalmKey(key: VisualKey): boolean {
  return (PALM_KEYS as readonly VisualKey[]).includes(key);
}

/** Cruiser livery per difficulty variant. */
export const POLICE_VEHICLE_KEYS = {
  standard: 'veh.police',
  speed: 'veh.police.speed',
  heavy: 'veh.police.heavy',
} as const satisfies Record<PoliceKind, VisualKey>;
