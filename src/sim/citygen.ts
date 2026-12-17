import { clamp } from '../core/math';
import { Rng } from '../core/rng';
import { CITY, DELIVERY, WORLD } from '../content/balance';
import { DISTRICTS, districtAt, districtDef, type DistrictId } from '../content/districts';
import { NPC_VEHICLE_KEYS, ALL_BUILDING_KEYS, CITY_BUILDING_KEYS, LANDMARK_KEYS, STREET_PROP_KEYS, PALM_KEYS, VISUALS, isPalmKey, type VisualKey, type VisualSize } from '../content/visuals';
import type { City, CityBlock, CityDistrict } from './city';
import { StaticGrid } from './collision';
import { buildLaneGraph } from './lanes';

const SIDEWALK = CITY.sidewalk;
const BUILDING_GAP = 2.4;
/** Don't repeat the same building key within this radius (metres). */
const BUILDING_REPEAT_DISTANCE = 55;
/** Landmarks of every type are spread evenly, this many per district. */
const LANDMARKS_PER_DISTRICT = 4;
const PALM_SPACING = 34;
const LAMP_SPACING = 60;
/** Distance from the curb into the pavement for small street furniture. */
const SIDEWALK_INSET = 1;
const SIGNAL_INSET = 0.9;
const INTERSECTION_CORNERS: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];

type BlockSide = 'n' | 'e' | 's' | 'w';
const BLOCK_SIDES: readonly BlockSide[] = ['n', 'e', 's', 'w'];

interface SidewalkSide {
  length: number;
  major: boolean;
  point: (along: number, inset?: number) => { x: number; y: number };
}

interface GridLine {
  pos: number;
  width: number;
  major: boolean;
}

interface IdSource {
  next: number;
}

/**
 * Roads are laid out as a grid of lines with variable block sizes. Between two
 * consecutive lines lies a block whose interior is inset by road half-width and
 * sidewalk, so the pavement, curb and asphalt never overlap.
 */
function computeLines(rng: Rng, limit: number): GridLine[] {
  const lines: GridLine[] = [];
  let pos = CITY.margin;
  let index = 0;

  while (pos < limit) {
    const major = index % 3 === 0;
    const width = major ? CITY.avenueWidth : CITY.streetWidth;
    lines.push({ pos, width, major });

    const nextMajor = (index + 1) % 3 === 0;
    const nextWidth = nextMajor ? CITY.avenueWidth : CITY.streetWidth;
    const block = rng.float(CITY.blockMin, CITY.blockMax);

    pos += width / 2 + SIDEWALK + block + SIDEWALK + nextWidth / 2;
    index++;
  }

  return lines;
}

/**
 * The west border starts at `CITY.margin`, so the east border must end at the
 * mirrored position. If the random grid stops short, add the boundary avenue
 * there instead of leaving a wide field before the forest edge.
 */
function closeEastBorder(lines: GridLine[], size: number): void {
  const target = size - CITY.margin;
  const last = lines[lines.length - 1];
  if (!last) {
    lines.push({ pos: target, width: CITY.avenueWidth, major: true });
    return;
  }

  const gap = target - (last.pos + last.width / 2);
  if (gap >= 40) {
    lines.push({ pos: target, width: CITY.avenueWidth, major: true });
  }
}

function districtOf(x: number, y: number): CityDistrict {
  return districtAt(x, y);
}

function touchesRoad(
  roads: readonly { pos: number; width: number; major: boolean }[],
  edge: number,
  side: 'start' | 'end',
): boolean {
  for (const road of roads) {
    if (!road.major) continue;
    const curb = side === 'start' ? road.pos + road.width / 2 : road.pos - road.width / 2;
    if (Math.abs(curb - edge) < 0.5) return true;
  }
  return false;
}

/**
 * The 3 m pavement ring around a block. `point(along, inset)` walks the curb
 * edge of one side; `inset` is how far into the sidewalk the prop sits.
 */
function sidewalkSide(city: City, block: CityBlock, side: BlockSide): SidewalkSide {
  switch (side) {
    case 'n': {
      const y = block.y - SIDEWALK;
      return {
        length: block.w,
        major: touchesRoad(city.roadsH, y, 'start'),
        point: (along, inset = SIDEWALK_INSET) => ({ x: block.x + along, y: y + inset }),
      };
    }
    case 's': {
      const y = block.y + block.h + SIDEWALK;
      return {
        length: block.w,
        major: touchesRoad(city.roadsH, y, 'end'),
        point: (along, inset = SIDEWALK_INSET) => ({ x: block.x + along, y: y - inset }),
      };
    }
    case 'w': {
      const x = block.x - SIDEWALK;
      return {
        length: block.h,
        major: touchesRoad(city.roadsV, x, 'start'),
        point: (along, inset = SIDEWALK_INSET) => ({ x: x + inset, y: block.y + along }),
      };
    }
    default: {
      const x = block.x + block.w + SIDEWALK;
      return {
        length: block.h,
        major: touchesRoad(city.roadsV, x, 'end'),
        point: (along, inset = SIDEWALK_INSET) => ({ x: x - inset, y: block.y + along }),
      };
    }
  }
}

/** Props hug the curb; the helper stays for future wide street furniture. */
function insetFor(_key: VisualKey): number {
  return SIDEWALK_INSET;
}

/** Keeps small props at least ~20 px apart at the tile scale. */
function canPlaceProp(city: City, x: number, y: number, key: VisualKey, scale = 1): boolean {
  const size = VISUALS[key].size;
  const radius = (Math.max(size.w, size.d) / 2) * scale;

  for (const prop of city.props) {
    const other = VISUALS[prop.key].size;
    const otherRadius = (Math.max(other.w, other.d) / 2) * (prop.scale ?? 1);
    if (Math.hypot(prop.x - x, prop.y - y) < radius + otherRadius + CITY.propClearance) {
      return false;
    }
  }

  // Parked cars now sit on the pavement: keep street furniture out of them.
  for (const car of city.parkedCars) {
    const carSize = VISUALS[car.key].size;
    const alongX = Math.abs(Math.cos(car.angle)) > 0.5;
    const hx = (alongX ? carSize.w : carSize.d) / 2;
    const hy = (alongX ? carSize.d : carSize.w) / 2;
    if (Math.abs(car.x - x) < hx + radius + 0.2 && Math.abs(car.y - y) < hy + radius + 0.2) {
      return false;
    }
  }

  return true;
}

/** Palms vary from -20 % to +10 % so the tree line does not look copy-pasted. */
function palmScale(rng: Rng): number {
  return rng.float(0.8, 1.1);
}

function addProp(
  city: City,
  ids: IdSource,
  block: CityBlock,
  side: BlockSide,
  along: number,
  key: VisualKey,
  scale = 1,
): void {
  const info = sidewalkSide(city, block, side);
  const point = info.point(along, insetFor(key));
  if (!canPlaceProp(city, point.x, point.y, key, scale)) return;

  city.props.push({
    id: ids.next++,
    x: point.x,
    y: point.y,
    key,
    scale,
    // Street furniture keeps its north-facing sprite; only map-edge road
    // barriers are allowed to rotate with the road.
    angle: 0,
  });
}

function addSidewalkProp(
  city: City,
  rng: Rng,
  ids: IdSource,
  block: CityBlock,
  key: VisualKey,
  side: BlockSide = rng.pick(BLOCK_SIDES),
  along?: number,
): void {
  const info = sidewalkSide(city, block, side);
  const t = along ?? rng.float(5, Math.max(6, info.length - 5));
  addProp(city, ids, block, side, t, key, isPalmKey(key) ? palmScale(rng) : 1);
}

function onSidewalk(blocks: readonly CityBlock[], x: number, y: number): boolean {
  for (const block of blocks) {
    const outer =
      x >= block.x - SIDEWALK &&
      x <= block.x + block.w + SIDEWALK &&
      y >= block.y - SIDEWALK &&
      y <= block.y + block.h + SIDEWALK;
    if (!outer) continue;

    const inner =
      x > block.x &&
      x < block.x + block.w &&
      y > block.y &&
      y < block.y + block.h;
    if (!inner) return true;
  }
  return false;
}

/**
 * Landmarks are hand-authored silhouettes (GDD §9). They occupy a whole block
 * so they never intersect generated buildings, keep a south facade for a
 * balcony target, and get a couple of themed props around them.
 */
function tryLandmark(
  block: CityBlock,
  rng: Rng,
  city: City,
  ids: IdSource,
  counts: Record<DistrictId, number>,
  buildingCounts: Map<VisualKey, number>,
): boolean {
  for (const building of city.buildings) {
    if (
      building.key.startsWith('lm.') &&
      building.x > block.x - 1 &&
      building.x < block.x + block.w + 1 &&
      building.y > block.y - 1 &&
      building.y < block.y + block.h + 1
    ) {
      return false;
    }
  }

  const def = districtDef(block.district);
  const index = counts[def.id];
  if (index >= LANDMARKS_PER_DISTRICT) return false;

  const totalPlaced = counts.strip + counts.docks + counts.heights;
  let key: VisualKey | null = null;
  let size: VisualSize | null = null;
  for (let attempt = 0; attempt < LANDMARK_KEYS.length; attempt++) {
    const candidate = LANDMARK_KEYS[(totalPlaced + attempt) % LANDMARK_KEYS.length]!;
    const candidateSize = VISUALS[candidate].size;
    if (block.w < candidateSize.w + 6 || block.h < candidateSize.d + 8) continue;
    key = candidate;
    size = candidateSize;
    break;
  }
  if (!key || !size) return false;

  const x = block.x + block.w / 2;
  const y = block.y + block.h - size.d / 2 - 1.2;

  city.buildings.push({
    id: ids.next++,
    x,
    y,
    w: size.w,
    d: size.d,
    h: size.h,
    key,
    district: def.id,
    facade: 's',
    landmark: true,
  });
  counts[def.id] += 1;
  buildingCounts.set(key, (buildingCounts.get(key) ?? 0) + 1);

  const propCount = 2 + Math.round(rng.float(0, 2));
  for (let i = 0; i < propCount; i++) {
    addSidewalkProp(city, rng, ids, block, rng.pick(STREET_PROP_KEYS));
  }

  return true;
}

function dropPropsInside(city: City, x: number, y: number, w: number, d: number): void {
  for (let i = city.props.length - 1; i >= 0; i--) {
    const prop = city.props[i]!;
    if (
      prop.x > x - w / 2 - 1 &&
      prop.x < x + w / 2 + 1 &&
      prop.y > y - d / 2 - 1 &&
      prop.y < y + d / 2 + 1
    ) {
      city.props.splice(i, 1);
    }
  }
}

function nearestSameBuildingDistance(city: City, key: VisualKey, x: number, y: number): number {
  let nearest = Number.POSITIVE_INFINITY;
  for (const other of city.buildings) {
    if (other.key !== key) continue;
    nearest = Math.min(nearest, Math.hypot(other.x - x, other.y - y));
  }
  return nearest;
}

function sameBuildingTooClose(city: City, key: VisualKey, x: number, y: number): boolean {
  return nearestSameBuildingDistance(city, key, x, y) < BUILDING_REPEAT_DISTANCE;
}

interface RowBuilding {
  key: VisualKey;
  size: VisualSize;
  x: number;
  y: number;
}

/**
 * Picks a fitting facade key for the current cursor. First pass avoids repeating
 * the same key within {@link BUILDING_REPEAT_DISTANCE}; the fallback still fills
 * the row on narrow blocks where no other key fits.
 */
function pickRowBuilding(
  keys: readonly VisualKey[],
  rng: Rng,
  city: City,
  cursor: number,
  limit: number,
  block: CityBlock,
  atTop: boolean,
  used: ReadonlySet<VisualKey>,
  counts: Map<VisualKey, number>,
): RowBuilding | null {
  const candidateFor = (key: VisualKey): RowBuilding | null => {
    const size = VISUALS[key].size;
    if (cursor + size.w > limit) return null;
    const x = cursor + size.w / 2;
    const y = atTop
      ? block.y + size.d / 2 + 1.2
      : block.y + block.h - size.d / 2 - 1.2;
    return { key, size, x, y };
  };

  const candidatesFor = (
    allowUsed: boolean,
  ): Array<{ key: VisualKey; candidate: RowBuilding; count: number }> => {
    const out: Array<{ key: VisualKey; candidate: RowBuilding; count: number }> = [];
    for (const key of keys) {
      if (!allowUsed && used.has(key)) continue;
      const candidate = candidateFor(key);
      if (!candidate) continue;
      out.push({ key, candidate, count: counts.get(key) ?? 0 });
    }
    return out;
  };

  // Distance first: never park an identical facade closer than the repeat
  // radius if any other key can fill the slot. Among the far-enough candidates
  // take the least-used type, so the global counts stay balanced.
  const unused = candidatesFor(false);
  const candidatePool = unused.length > 0 ? unused : candidatesFor(true);
  if (candidatePool.length === 0) return null;

  let pool = candidatePool.filter(
    (entry) =>
      !sameBuildingTooClose(city, entry.key, entry.candidate.x, entry.candidate.y),
  );
  if (pool.length === 0) {
    // No key is far enough: keep the least-close one instead of a random one.
    let bestDistance = -1;
    for (const entry of candidatePool) {
      bestDistance = Math.max(
        bestDistance,
        nearestSameBuildingDistance(city, entry.key, entry.candidate.x, entry.candidate.y),
      );
    }
    pool = candidatePool.filter(
      (entry) =>
        nearestSameBuildingDistance(city, entry.key, entry.candidate.x, entry.candidate.y) >=
        bestDistance - 0.001,
    );
  }

  const minCount = Math.min(...pool.map((entry) => entry.count));
  const best = pool.filter((entry) => entry.count === minCount);
  const chosen = best[rng.int(0, best.length - 1)]!;
  counts.set(chosen.key, chosen.count + 1);
  return chosen.candidate;
}

function fillBlock(
  block: CityBlock,
  rng: Rng,
  city: City,
  ids: IdSource,
  counts: Map<VisualKey, number>,
): void {
  const keys = ALL_BUILDING_KEYS;
  const twoRows = block.h > 48;
  const rows = twoRows ? 2 : 1;
  const used = new Set<VisualKey>();

  for (let row = 0; row < rows; row++) {
    // Single-row blocks keep the building against the south street so it has a
    // camera-facing facade for delivery balconies.
    const atTop = rows === 2 && row === 0;
    let cursor = block.x + 1.2;
    const limit = block.x + block.w - 1.2;

    while (cursor < limit) {
      const choice = pickRowBuilding(
        keys,
        rng,
        city,
        cursor,
        limit,
        block,
        atTop,
        used,
        counts,
      );
      if (!choice) break;

      used.add(choice.key);
      city.buildings.push({
        id: ids.next++,
        x: choice.x,
        y: choice.y,
        w: choice.size.w,
        d: choice.size.d,
        h: choice.size.h,
        key: choice.key,
        district: block.district,
        facade: atTop ? 'n' : 's',
      });

      cursor += choice.size.w + BUILDING_GAP;
    }
  }
}

function fillPark(block: CityBlock, rng: Rng, city: City, ids: IdSource): void {
  const count = rng.int(4, 8);
  for (let i = 0; i < count; i++) {
    addSidewalkProp(city, rng, ids, block, rng.pick(PALM_KEYS));
  }
}

function addParkedCar(block: CityBlock, rng: Rng, city: City, ids: IdSource): void {
  const density = districtDef(block.district).trafficDensity;
  if (!rng.chance(CITY.parkedChance * density)) return;

  const key: VisualKey = rng.pick(NPC_VEHICLE_KEYS);
  const size = VISUALS[key].size;
  const side = rng.int(0, 3);
  // Straddle the curb: half the car stays on the pavement, half hangs over
  // the road edge, like a real curbside parking bay.
  const inset = SIDEWALK - 0.4;
  let x: number;
  let y: number;
  let angle: number;

  switch (side) {
    case 0: // north curb
      x = rng.float(block.x + 5, block.x + block.w - 5);
      y = block.y - inset;
      angle = rng.chance(0.5) ? 0 : Math.PI;
      break;
    case 1: // east curb
      x = block.x + block.w + inset;
      y = rng.float(block.y + 5, block.y + block.h - 5);
      angle = rng.chance(0.5) ? Math.PI / 2 : -Math.PI / 2;
      break;
    case 2: // south curb
      x = rng.float(block.x + 5, block.x + block.w - 5);
      y = block.y + block.h + inset;
      angle = rng.chance(0.5) ? 0 : Math.PI;
      break;
    default: // west curb
      x = block.x - inset;
      y = rng.float(block.y + 5, block.y + block.h - 5);
      angle = rng.chance(0.5) ? Math.PI / 2 : -Math.PI / 2;
      break;
  }

  const alongX = Math.abs(Math.cos(angle)) > 0.5;
  const hx = (alongX ? size.w : size.d) / 2;
  const hy = (alongX ? size.d : size.w) / 2;

  // Do not drop a car through an existing palm/planter.
  for (const prop of city.props) {
    const propSize = VISUALS[prop.key].size;
    const radius = (Math.max(propSize.w, propSize.d) / 2) * (prop.scale ?? 1);
    if (Math.abs(prop.x - x) < hx + radius + 0.2 && Math.abs(prop.y - y) < hy + radius + 0.2) {
      return;
    }
  }

  const id = ids.next++;
  city.parkedCars.push({ id, x, y, angle, key });

  city.colliders.insert({ id, aabb: { minX: x - hx, minY: y - hy, maxX: x + hx, maxY: y + hy } });
}

/**
 * Balconies go on south walls only: at a 70° camera the north facade is hidden
 * by the building itself. Every block has at least one south-facing row.
 */
function addTargets(city: City, rng: Rng, ids: IdSource): void {
  for (const building of city.buildings) {
    if (building.facade !== 's') continue;
    if (building.h < DELIVERY.targetHeightMin + 2) continue;
    if (!rng.chance(DELIVERY.targetChance)) continue;

    const maxZ = Math.min(DELIVERY.targetHeightMax, building.h - 2);
    const z = clamp(rng.float(DELIVERY.targetHeightMin, maxZ), DELIVERY.targetHeightMin, maxZ);

    city.targets.push({
      id: ids.next++,
      buildingId: building.id,
      x: building.x + rng.float(-building.w * 0.3, building.w * 0.3),
      y: building.y + building.d / 2 + DELIVERY.balconyOffset,
      z,
    });
  }
}

/**
 * Street furniture follows the pavement ring of every block: palms and lamps
 * on the curb side, plus bins, planters and signs. Nothing is dropped in the
 * middle of a sidewalk or on the asphalt anymore.
 */
function addStreetProps(city: City, rng: Rng, ids: IdSource): void {
  for (const block of city.blocks) {
    for (const side of BLOCK_SIDES) {
      const info = sidewalkSide(city, block, side);
      const step = info.major ? PALM_SPACING : LAMP_SPACING;
      const chance = info.major ? 0.62 : 0.34;

      for (let t = 5; t < info.length - 5; t += step) {
        if (!rng.chance(chance)) continue;
        addSidewalkProp(
          city,
          rng,
          ids,
          block,
          info.major ? rng.pick(PALM_KEYS) : 'prp.light.a',
          side,
          t + rng.float(-2, 2),
        );
      }

      // A little clutter between the palms keeps the pavement alive.
      if (rng.chance(0.34)) {
        let clutter: VisualKey;
        if (rng.chance(0.58)) clutter = 'prp.bin.a';
        else if (rng.chance(0.55)) clutter = 'prp.planter';
        else {
          clutter = rng.pick(['prp.roadsign.a', 'prp.roadsign.b'] as const);
        }
        addSidewalkProp(city, rng, ids, block, clutter, side);
      }
    }
  }

  addTrafficLights(city, rng, ids);
  addStopSigns(city, rng, ids);
}

function nearRoad(value: number, roads: readonly { pos: number; width: number }[], clearance: number): boolean {
  for (const road of roads) {
    if (Math.abs(value - road.pos) < road.width / 2 + clearance) return true;
  }
  return false;
}

function addStaticProp(
  city: City,
  ids: IdSource,
  key: VisualKey,
  x: number,
  y: number,
  angle: number,
  solid: boolean,
  depthY?: number,
  scale = 1,
): void {
  const id = ids.next++;
  city.props.push({ id, x, y, key, angle, scale, depthY });

  if (!solid) return;
  const size = VISUALS[key].size;
  const alongX = Math.abs(Math.cos(angle)) > 0.5;
  const hx = ((alongX ? size.w : size.d) / 2) * scale;
  const hy = ((alongX ? size.d : size.w) / 2) * scale;
  city.colliders.insert({ id, aabb: { minX: x - hx, minY: y - hy, maxX: x + hx, maxY: y + hy } });
}

function addParkedPolice(city: City, ids: IdSource, x: number, y: number, angle: number): void {
  const id = ids.next++;
  const size = VISUALS['veh.police'].size;
  city.parkedCars.push({ id, x, y, angle, key: 'veh.police' });

  const alongX = Math.abs(Math.cos(angle)) > 0.5;
  const hx = (alongX ? size.w : size.d) / 2;
  const hy = (alongX ? size.d : size.w) / 2;
  city.colliders.insert({ id, aabb: { minX: x - hx, minY: y - hy, maxX: x + hx, maxY: y + hy } });
}

function addRoadblock(
  city: City,
  ids: IdSource,
  road: { pos: number; width: number; major: boolean },
  axis: 'v' | 'h',
  edge: 'min' | 'max',
): void {
  const line = 44;
  const policeLine = 25;
  const span = road.width + 1;
  const count = Math.max(2, Math.ceil(span / 4.3));
  const step = span / count;

  for (let i = 0; i < count; i++) {
    const offset = -span / 2 + step * (i + 0.5);
    if (axis === 'v') {
      addStaticProp(
        city,
        ids,
        'prp.barrier.a',
        road.pos + offset,
        edge === 'min' ? line : city.size - line,
        0,
        true,
      );
    } else {
      addStaticProp(
        city,
        ids,
        'prp.barrier.a',
        edge === 'min' ? line : city.size - line,
        road.pos + offset,
        Math.PI / 2,
        true,
      );
    }
  }

  const policeCount = road.major ? 2 : 1;
  for (let i = 0; i < policeCount; i++) {
    const offset = policeCount === 1 ? 0 : (i === 0 ? -1 : 1) * Math.min(4, road.width * 0.22);
    if (axis === 'v') {
      addParkedPolice(
        city,
        ids,
        road.pos + offset,
        edge === 'min' ? policeLine : city.size - policeLine,
        edge === 'min' ? Math.PI / 2 : -Math.PI / 2,
      );
    } else {
      addParkedPolice(
        city,
        ids,
        edge === 'min' ? policeLine : city.size - policeLine,
        road.pos + offset,
        edge === 'min' ? 0 : Math.PI,
      );
    }
  }
}

/**
 * Map edges: a dense palm/planter forest on the north/west/east borders and
 * dead-end roads blocked by concrete barriers with parked police cruisers.
 * The south edge is already beach and water.
 */
function addMapEdges(city: City, rng: Rng, ids: IdSource): void {
  const size = city.size;
  const step = 7;
  const keys: readonly VisualKey[] = [...PALM_KEYS, 'prp.planter'];

  for (let x = 2; x < size; x += step) {
    if (nearRoad(x, city.roadsV, 13)) continue;
    for (const y of [9, 20, 31]) {
      const key = rng.pick(keys);
      addStaticProp(
        city,
        ids,
        key,
        x + rng.float(-2, 2),
        y + rng.float(-2, 2),
        0,
        false,
        undefined,
        isPalmKey(key) ? palmScale(rng) : 1,
      );
    }
  }

  for (let y = 36; y < city.beachY - 10; y += step) {
    if (nearRoad(y, city.roadsH, 13)) continue;
    for (const x of [9, 20, 31, size - 31, size - 20, size - 9]) {
      const key = rng.pick(keys);
      addStaticProp(
        city,
        ids,
        key,
        x + rng.float(-2, 2),
        y + rng.float(-2, 2),
        0,
        false,
        undefined,
        isPalmKey(key) ? palmScale(rng) : 1,
      );
    }
  }

  for (const road of city.roadsV) addRoadblock(city, ids, road, 'v', 'min');
  for (const road of city.roadsH) {
    addRoadblock(city, ids, road, 'h', 'min');
    addRoadblock(city, ids, road, 'h', 'max');
  }
}

/** One signal per intersection, two on major-major crossings. */
function addTrafficLights(city: City, rng: Rng, ids: IdSource): void {
  for (const roadV of city.roadsV) {
    for (const roadH of city.roadsH) {
      const [sx, sy] = rng.pick(INTERSECTION_CORNERS);
      const offsetX = roadV.width / 2 + SIGNAL_INSET;
      const offsetY = roadH.width / 2 + SIGNAL_INSET;

      const x = roadV.pos + sx * offsetX;
      const y = roadH.pos + sy * offsetY;
      if (onSidewalk(city.blocks, x, y) && canPlaceProp(city, x, y, 'prp.trafficlight.a')) {
        city.props.push({ id: ids.next++, x, y, key: 'prp.trafficlight.a', angle: 0 });
      }

      if (roadV.major && roadH.major) {
        const ox = roadV.pos - sx * offsetX;
        const oy = roadH.pos - sy * offsetY;
        if (
          onSidewalk(city.blocks, ox, oy) &&
          canPlaceProp(city, ox, oy, 'prp.trafficlight.a')
        ) {
          city.props.push({ id: ids.next++, x: ox, y: oy, key: 'prp.trafficlight.a', angle: 0 });
        }
      }
    }
  }
}

function hasTrafficLightNear(city: City, x: number, y: number): boolean {
  for (const prop of city.props) {
    if (prop.key !== 'prp.trafficlight.a') continue;
    if (Math.hypot(prop.x - x, prop.y - y) < 2.2) return true;
  }
  return false;
}

/**
 * Stop signs share the traffic-light corners but never the exact same spot:
 * an intersection with a signal gets no stop sign on that corner.
 */
function addStopSigns(city: City, rng: Rng, ids: IdSource): void {
  for (const roadV of city.roadsV) {
    for (const roadH of city.roadsH) {
      if (!rng.chance(CITY.stopSignChance)) continue;

      const offsetX = roadV.width / 2 + SIGNAL_INSET;
      const offsetY = roadH.width / 2 + SIGNAL_INSET;
      const start = rng.int(0, INTERSECTION_CORNERS.length - 1);

      for (let i = 0; i < INTERSECTION_CORNERS.length; i++) {
        const [sx, sy] = INTERSECTION_CORNERS[(start + i) % INTERSECTION_CORNERS.length]!;
        const x = roadV.pos + sx * offsetX;
        const y = roadH.pos + sy * offsetY;
        if (!onSidewalk(city.blocks, x, y)) continue;
        if (hasTrafficLightNear(city, x, y)) continue;
        if (!canPlaceProp(city, x, y, 'prp.stopsign.a')) continue;
        city.props.push({ id: ids.next++, x, y, key: 'prp.stopsign.a', angle: 0 });
        break;
      }
    }
  }
}

function addWalls(city: City, ids: IdSource): void {
  const size = city.size;
  const wall = (minX: number, minY: number, maxX: number, maxY: number): void => {
    city.colliders.insert({ id: ids.next++, aabb: { minX, minY, maxX, maxY } });
  };

  // The forest sits outside these walls; roads keep their visual continuation
  // but the player stops at the tree line.
  wall(-400, -400, size + 400, 36); // north forest edge
  wall(-400, 0, 36, size + 400); // west forest edge
  wall(size - 36, 0, size + 400, size + 400); // east forest edge
  wall(-400, city.waterY, size + 400, city.waterY + 400); // water edge
}

function chooseSpawn(city: City, roadsH: GridLine[], roadsV: GridLine[]): void {
  // Start in Sunset Strip (GDD §9): the widest avenues and the pink/orange
  // palette read best in the first seconds of a run.
  const targetY = city.size * 0.28;
  let road = roadsH.find((line) => line.major) ?? roadsH[0]!;
  for (const line of roadsH) {
    if (!line.major) continue;
    if (Math.abs(line.pos - targetY) < Math.abs(road.pos - targetY)) road = line;
  }

  let spawnX = city.size * 0.5;
  for (let i = 0; i < roadsV.length - 1; i++) {
    const a = roadsV[i]!;
    const b = roadsV[i + 1]!;
    if (a.pos < spawnX && b.pos > spawnX) {
      spawnX = (a.pos + b.pos) * 0.5;
      break;
    }
  }

  // Stay on the centre line: parking occupies the curb lanes.
  const spawnY = road.pos;

  for (let attempt = 0; attempt < 16; attempt++) {
    // Keep a clear car-and-a-half margin: parked cars sit on the same curb.
    const free = city.colliders.query({
      minX: spawnX - 6,
      minY: spawnY - 3.2,
      maxX: spawnX + 6,
      maxY: spawnY + 3.2,
    });
    if (free.length === 0) break;
    spawnX += road.width + 4;
  }

  city.spawn = { x: spawnX, y: spawnY, angle: 0 };
}

/**
 * Converts ~30 % of the row-placed landmark facades into regular buildings.
 * The footprint only shrinks, positions stay in their rows, so the total number
 * of buildings is unchanged while `lm.*` becomes rarer.
 */
function shrinkRowLandmarks(city: City): void {
  const landmarkCounts = new Map<VisualKey, number>();
  const rowByKey = new Map<VisualKey, typeof city.buildings>();
  for (const building of city.buildings) {
    if (!building.key.startsWith('lm.')) continue;
    landmarkCounts.set(building.key, (landmarkCounts.get(building.key) ?? 0) + 1);
    if (building.landmark) continue;
    const rows = rowByKey.get(building.key);
    if (rows) rows.push(building);
    else rowByKey.set(building.key, [building]);
  }

  const regularCounts = new Map<VisualKey, number>();
  for (const building of city.buildings) {
    if (building.key.startsWith('lm.')) continue;
    regularCounts.set(building.key, (regularCounts.get(building.key) ?? 0) + 1);
  }

  const convert = (building: (typeof city.buildings)[number]): void => {
    const maxWidth = building.w;
    const maxDepth = building.d;
    const fitting = CITY_BUILDING_KEYS.flatMap((key) => {
      const size = VISUALS[key].size;
      if (size.w > maxWidth + 1e-6 || size.d > maxDepth + 1e-6) return [];
      return [{
        key,
        count: regularCounts.get(key) ?? 0,
        distance: nearestSameBuildingDistance(city, key, building.x, building.y),
      }];
    });
    if (fitting.length === 0) return;

    const far = fitting.filter((entry) => entry.distance >= BUILDING_REPEAT_DISTANCE);
    const pool = far.length > 0 ? far : fitting;
    const minCount = Math.min(...pool.map((entry) => entry.count));
    const cheapest = pool.filter((entry) => entry.count === minCount);
    // With no far-enough option, at least take the one that is least cramped.
    const chosen = far.length > 0
      ? cheapest[0]!
      : cheapest.reduce((a, b) => (b.distance > a.distance ? b : a), cheapest[0]!);

    const size = VISUALS[chosen.key].size;
    building.key = chosen.key;
    building.w = size.w;
    building.d = size.d;
    building.h = size.h;
    regularCounts.set(chosen.key, chosen.count + 1);
  };

  for (const key of LANDMARK_KEYS) {
    const rows = rowByKey.get(key) ?? [];
    const total = landmarkCounts.get(key) ?? 0;
    const goal = Math.min(rows.length, Math.round(total * 0.3));
    if (goal <= 0) continue;
    const step = rows.length / goal;
    for (let i = 0; i < goal; i++) {
      convert(rows[Math.floor(i * step)]!);
    }
  }
}

export function generateCity(seed: number): City {
  const rng = new Rng(seed);
  const size = WORLD.size;
  const linesV = computeLines(rng, size - CITY.margin);
  const linesH = computeLines(rng, size - CITY.southInset);
  closeEastBorder(linesV, size);
  const ids: IdSource = { next: 1 };

  const roadsV = linesV.map((line) => ({
    axis: 'v' as const,
    pos: line.pos,
    width: line.width,
    major: line.major,
  }));
  const roadsH = linesH.map((line) => ({
    axis: 'h' as const,
    pos: line.pos,
    width: line.width,
    major: line.major,
  }));

  const city: City = {
    seed,
    size,
    roadsV,
    roadsH,
    lanes: buildLaneGraph(roadsV, roadsH),
    blocks: [],
    buildings: [],
    props: [],
    parkedCars: [],
    targets: [],
    colliders: new StaticGrid(20),
    spawn: { x: size * 0.5, y: size * 0.44, angle: 0 },
    beachY: size - CITY.beachInset,
    waterY: size - CITY.waterInset,
  };

  const landmarks: Record<DistrictId, number> = { strip: 0, docks: 0, heights: 0 };
  const buildingCounts = new Map<VisualKey, number>();

  const populateBlock = (block: CityBlock): void => {
    city.blocks.push(block);

    const landmark =
      block.kind === 'built' && rng.chance(0.24) && tryLandmark(block, rng, city, ids, landmarks, buildingCounts);

    if (landmark) {
      // The whole block is the landmark plaza; no regular buildings on top.
    } else if (block.kind === 'built') {
      fillBlock(block, rng, city, ids, buildingCounts);
    } else {
      fillPark(block, rng, city, ids);
    }

    addParkedCar(block, rng, city, ids);
  };

  for (let i = 0; i < linesV.length - 1; i++) {
    for (let j = 0; j < linesH.length - 1; j++) {
      const a = linesV[i]!;
      const b = linesV[i + 1]!;
      const c = linesH[j]!;
      const d = linesH[j + 1]!;

      const x = a.pos + a.width / 2 + SIDEWALK;
      const right = b.pos - b.width / 2 - SIDEWALK;
      const y = c.pos + c.width / 2 + SIDEWALK;
      const bottom = d.pos - d.width / 2 - SIDEWALK;
      const w = right - x;
      const h = bottom - y;
      if (w < 24 || h < 24) continue;

      const district = districtOf((x + right) / 2, (y + bottom) / 2);
      const kind: CityBlock['kind'] = rng.chance(CITY.parkChance) ? 'park' : 'built';
      populateBlock({ x, y, w, h, district, kind });
    }
  }

  // Guarantee the target number of landmarks in every district even on seeds
  // where the random pass did not hit a large enough block. Parks are safe to
  // convert; on park-less districts a regular block is cleared instead.
  const landmarkFits = (block: CityBlock): boolean =>
    LANDMARK_KEYS.some((key) => {
      const size = VISUALS[key].size;
      return block.w >= size.w + 6 && block.h >= size.d + 8;
    });

  const clearRegularBuildings = (block: CityBlock): void => {
    for (let i = city.buildings.length - 1; i >= 0; i--) {
      const building = city.buildings[i]!;
      if (!building.key.startsWith('bld.')) continue;
      if (
        building.x > block.x &&
        building.x < block.x + block.w &&
        building.y > block.y &&
        building.y < block.y + block.h
      ) {
        city.buildings.splice(i, 1);
      }
    }
  };

  for (const def of DISTRICTS) {
    for (const pass of ['park', 'built'] as const) {
      while (landmarks[def.id] < LANDMARKS_PER_DISTRICT) {
        let placed = false;
        for (const block of city.blocks) {
          if (block.district !== def.id || block.kind !== pass) continue;
          if (!landmarkFits(block)) continue;
          if (pass === 'built') clearRegularBuildings(block);
          if (!tryLandmark(block, rng, city, ids, landmarks, buildingCounts)) continue;
          const building = city.buildings[city.buildings.length - 1]!;
          dropPropsInside(city, building.x, building.y, building.w, building.d);
          placed = true;
          break;
        }
        if (!placed) break;
      }
      if (landmarks[def.id] >= LANDMARKS_PER_DISTRICT) break;
    }
  }

  shrinkRowLandmarks(city);

  for (const building of city.buildings) {
    city.colliders.insert({
      id: building.id,
      aabb: {
        minX: building.x - building.w / 2,
        minY: building.y - building.d / 2,
        maxX: building.x + building.w / 2,
        maxY: building.y + building.d / 2,
      },
    });
  }

  addTargets(city, rng, ids);
  addStreetProps(city, rng, ids);
  addMapEdges(city, rng, ids);
  addWalls(city, ids);
  chooseSpawn(city, linesH, linesV);

  return city;
}
