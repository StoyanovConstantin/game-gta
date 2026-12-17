/**
 * Loading plan for real art (M5). Per-key definitions live in
 * `content/visuals.ts` (`real` field); this file describes the atlas files
 * themselves, so district atlases can be loaded lazily.
 *
 * Filled in by `tools/pack-assets` once the first art drop arrives.
 */
export type DistrictId = 'strip' | 'docks' | 'heights';

export interface AtlasFile {
  /** Phaser texture key. */
  key: string;
  /** Path relative to the game root, no leading slash. */
  file: string;
  /** Optional texture-packer JSON (JSON Hash, trim disabled). */
  json?: string;
  /** Load lazily when the player enters this district. */
  district?: DistrictId;
  /** Extra VRAM estimate for the quality selector, MB. */
  vramMb?: number;
}

export const ATLASES: readonly AtlasFile[] = [
  {
    key: 'veh.player',
    file: 'assets/atlas/veh.player.webp',
    vramMb: 0.1,
  },
  {
    key: 'veh.player.sunset',
    file: 'assets/atlas/veh.player.sunset.webp',
    vramMb: 0.1,
  },
  {
    key: 'veh.player.midnight',
    file: 'assets/atlas/veh.player.midnight.webp',
    vramMb: 0.1,
  },
  {
    key: 'veh.player.neon',
    file: 'assets/atlas/veh.player.neon.webp',
    vramMb: 0.1,
  },
  {
    key: 'veh.hatch.a',
    file: 'assets/atlas/veh.hatch.a.webp',
    vramMb: 0.1,
  },
  {
    key: 'veh.hatch.b',
    file: 'assets/atlas/veh.hatch.b.webp',
    vramMb: 0.1,
  },
  {
    key: 'veh.sedan.a',
    file: 'assets/atlas/veh.sedan.a.webp',
    vramMb: 0.1,
  },
  {
    key: 'veh.sedan.b',
    file: 'assets/atlas/veh.sedan.b.webp',
    vramMb: 0.1,
  },
  {
    key: 'veh.suv.a',
    file: 'assets/atlas/veh.suv.a.webp',
    vramMb: 0.1,
  },
  {
    key: 'veh.police',
    file: 'assets/atlas/veh.police.webp',
    vramMb: 0.1,
  },
  {
    key: 'veh.police.speed',
    file: 'assets/atlas/veh.police.speed.webp',
    vramMb: 0.1,
  },
  {
    key: 'veh.police.heavy',
    file: 'assets/atlas/veh.police.heavy.webp',
    vramMb: 0.1,
  },
  {
    key: 'veh.van.a',
    file: 'assets/atlas/veh.van.a.webp',
    vramMb: 0.1,
  },
  {
    key: 'bld.strip.artdeco.night',
    file: 'assets/atlas/bld.strip.artdeco.night.webp',
    vramMb: 0.2,
  },
  {
    key: 'bld.strip.artdeco.day',
    file: 'assets/atlas/bld.strip.artdeco.day.webp',
    vramMb: 0.2,
  },
  {
    key: 'bld.strip.cafe.night',
    file: 'assets/atlas/bld.strip.cafe.night.webp',
    vramMb: 0.1,
  },
  {
    key: 'bld.strip.cafe.day',
    file: 'assets/atlas/bld.strip.cafe.day.webp',
    vramMb: 0.1,
  },
  {
    key: 'bld.strip.shop.night',
    file: 'assets/atlas/bld.strip.shop.night.webp',
    vramMb: 0.3,
  },
  {
    key: 'bld.strip.shop.day',
    file: 'assets/atlas/bld.strip.shop.day.webp',
    vramMb: 0.3,
  },
  {
    key: 'bld.strip.hotel.night',
    file: 'assets/atlas/bld.strip.hotel.night.webp',
    vramMb: 0.2,
  },
  {
    key: 'bld.strip.hotel.day',
    file: 'assets/atlas/bld.strip.hotel.day.webp',
    vramMb: 0.2,
  },
  {
    key: 'bld.docks.warehouse.night',
    file: 'assets/atlas/bld.docks.warehouse.night.webp',
    vramMb: 0.2,
  },
  {
    key: 'bld.docks.warehouse.day',
    file: 'assets/atlas/bld.docks.warehouse.day.webp',
    vramMb: 0.2,
  },
  {
    key: 'bld.docks.crane.night',
    file: 'assets/atlas/bld.docks.crane.night.webp',
    vramMb: 0.2,
  },
  {
    key: 'bld.docks.crane.day',
    file: 'assets/atlas/bld.docks.crane.day.webp',
    vramMb: 0.2,
  },
  {
    key: 'bld.docks.office.night',
    file: 'assets/atlas/bld.docks.office.night.webp',
    vramMb: 0.4,
  },
  {
    key: 'bld.docks.office.day',
    file: 'assets/atlas/bld.docks.office.day.webp',
    vramMb: 0.4,
  },
  {
    key: 'bld.docks.depot.night',
    file: 'assets/atlas/bld.docks.depot.night.webp',
    vramMb: 0.4,
  },
  {
    key: 'bld.docks.depot.day',
    file: 'assets/atlas/bld.docks.depot.day.webp',
    vramMb: 0.4,
  },
  {
    key: 'bld.heights.tower.night',
    file: 'assets/atlas/bld.heights.tower.night.webp',
    vramMb: 0.2,
  },
  {
    key: 'bld.heights.tower.day',
    file: 'assets/atlas/bld.heights.tower.day.webp',
    vramMb: 0.2,
  },
  {
    key: 'bld.heights.condo.night',
    file: 'assets/atlas/bld.heights.condo.night.webp',
    vramMb: 0.4,
  },
  {
    key: 'bld.heights.condo.day',
    file: 'assets/atlas/bld.heights.condo.day.webp',
    vramMb: 0.4,
  },
  {
    key: 'bld.heights.pool.night',
    file: 'assets/atlas/bld.heights.pool.night.webp',
    vramMb: 0.3,
  },
  {
    key: 'bld.heights.pool.day',
    file: 'assets/atlas/bld.heights.pool.day.webp',
    vramMb: 0.3,
  },
  {
    key: 'bld.heights.mall.night',
    file: 'assets/atlas/bld.heights.mall.night.webp',
    vramMb: 0.6,
  },
  {
    key: 'bld.heights.mall.day',
    file: 'assets/atlas/bld.heights.mall.day.webp',
    vramMb: 0.6,
  },
  {
    key: 'lm.strip.tower.night',
    file: 'assets/atlas/lm.strip.tower.night.webp',
    vramMb: 0.8,
  },
  {
    key: 'lm.strip.tower.day',
    file: 'assets/atlas/lm.strip.tower.day.webp',
    vramMb: 0.8,
  },
  {
    key: 'lm.strip.theatre.night',
    file: 'assets/atlas/lm.strip.theatre.night.webp',
    vramMb: 0.8,
  },
  {
    key: 'lm.strip.theatre.day',
    file: 'assets/atlas/lm.strip.theatre.day.webp',
    vramMb: 0.8,
  },
  {
    key: 'lm.docks.crane.night',
    file: 'assets/atlas/lm.docks.crane.night.webp',
    vramMb: 0.7,
  },
  {
    key: 'lm.docks.crane.day',
    file: 'assets/atlas/lm.docks.crane.day.webp',
    vramMb: 0.7,
  },
  {
    key: 'prp.palm.a',
    file: 'assets/atlas/prp.palm.a.webp',
    vramMb: 0.1,
  },
  {
    key: 'prp.palm.b',
    file: 'assets/atlas/prp.palm.b.webp',
    vramMb: 0.1,
  },
  {
    key: 'prp.palm.c',
    file: 'assets/atlas/prp.palm.c.webp',
    vramMb: 0.1,
  },
  {
    key: 'prp.planter',
    file: 'assets/atlas/prp.planter.webp',
    vramMb: 0.1,
  },
  {
    key: 'prp.bin.a',
    file: 'assets/atlas/prp.bin.a.webp',
    vramMb: 0.1,
  },
  {
    key: 'prp.light.a',
    file: 'assets/atlas/prp.light.a.webp',
    vramMb: 0.1,
  },
  {
    key: 'prp.trafficlight.a',
    file: 'assets/atlas/prp.trafficlight.a.webp',
    vramMb: 0.1,
  },
  {
    key: 'prp.stopsign.a',
    file: 'assets/atlas/prp.stopsign.a.webp',
    vramMb: 0.1,
  },
  {
    key: 'prp.roadsign.a',
    file: 'assets/atlas/prp.roadsign.a.webp',
    vramMb: 0.1,
  },
  {
    key: 'prp.roadsign.b',
    file: 'assets/atlas/prp.roadsign.b.webp',
    vramMb: 0.1,
  },
  {
    key: 'prp.barrier.a',
    file: 'assets/atlas/prp.barrier.a.webp',
    vramMb: 0.1,
  },
  {
    key: 'gnd.road.straight',
    file: 'assets/atlas/gnd.road.straight.webp',
    vramMb: 0.1,
  },
  {
    key: 'gnd.road.asphalt',
    file: 'assets/atlas/gnd.road.asphalt.webp',
    vramMb: 0.3,
  },
  {
    key: 'gnd.road.corner',
    file: 'assets/atlas/gnd.road.corner.webp',
    vramMb: 0.3,
  },
  {
    key: 'gnd.road.cross',
    file: 'assets/atlas/gnd.road.cross.webp',
    vramMb: 0.3,
  },
  {
    key: 'gnd.road.crosswalk',
    file: 'assets/atlas/gnd.road.crosswalk.webp',
    vramMb: 0.3,
  },
  {
    key: 'gnd.sidewalk',
    file: 'assets/atlas/gnd.sidewalk.webp',
    vramMb: 0.3,
  },
  {
    key: 'gnd.plaza',
    file: 'assets/atlas/gnd.plaza.webp',
    vramMb: 0.3,
  },
  {
    key: 'gnd.grass',
    file: 'assets/atlas/gnd.grass.webp',
    vramMb: 0.3,
  },
  {
    key: 'gnd.sand',
    file: 'assets/atlas/gnd.sand.webp',
    vramMb: 0.3,
  },
  {
    key: 'gnd.water',
    file: 'assets/atlas/gnd.water.webp',
    vramMb: 0.3,
  },
  {
    key: 'gnd.foam',
    file: 'assets/atlas/gnd.foam.webp',
    vramMb: 0.1,
  },
  {
    key: 'gnd.beachEdge',
    file: 'assets/atlas/gnd.beachEdge.webp',
    vramMb: 0.1,
  },
  {
    key: 'gnd.roadVerge.n',
    file: 'assets/atlas/gnd.roadVerge.n.webp',
    vramMb: 0.1,
  },
  {
    key: 'gnd.roadVerge.s',
    file: 'assets/atlas/gnd.roadVerge.s.webp',
    vramMb: 0.1,
  },
  {
    key: 'gnd.roadVerge.e',
    file: 'assets/atlas/gnd.roadVerge.e.webp',
    vramMb: 0.1,
  },
  {
    key: 'gnd.roadVerge.w',
    file: 'assets/atlas/gnd.roadVerge.w.webp',
    vramMb: 0.1,
  },
];

export const ATLASES_BY_DISTRICT: Record<DistrictId, readonly AtlasFile[]> = {
  strip: ATLASES.filter((atlas) => atlas.district === 'strip'),
  docks: ATLASES.filter((atlas) => atlas.district === 'docks'),
  heights: ATLASES.filter((atlas) => atlas.district === 'heights'),
};
