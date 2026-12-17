import { describe, expect, it } from 'vitest';
import { CAR_BODY, CITY, DELIVERY } from '../content/balance';
import { VISUALS } from '../content/visuals';
import { generateCity } from './citygen';

function onAnySidewalk(city: ReturnType<typeof generateCity>, x: number, y: number): boolean {
  const s = CITY.sidewalk;
  for (const block of city.blocks) {
    const outer =
      x >= block.x - s &&
      x <= block.x + block.w + s &&
      y >= block.y - s &&
      y <= block.y + block.h + s;
    if (!outer) continue;

    const inner = x > block.x && x < block.x + block.w && y > block.y && y < block.y + block.h;
    if (!inner) return true;
  }
  return false;
}

function insideAnyBuilding(city: ReturnType<typeof generateCity>, x: number, y: number): boolean {
  for (const b of city.buildings) {
    if (
      x > b.x - b.w / 2 - 1 &&
      x < b.x + b.w / 2 + 1 &&
      y > b.y - b.d / 2 - 1 &&
      y < b.y + b.d / 2 + 1
    ) {
      return true;
    }
  }
  return false;
}

describe('generateCity', () => {
  it('is deterministic for a seed', () => {
    const a = generateCity(1337);
    const b = generateCity(1337);

    expect(a.buildings.length).toBe(b.buildings.length);
    expect(a.props.length).toBe(b.props.length);
    expect(a.buildings[0]).toEqual(b.buildings[0]);
    expect(a.spawn).toEqual(b.spawn);
    expect(a.roadsV).toEqual(b.roadsV);
  });

  it('changes with the seed', () => {
    const a = generateCity(1);
    const b = generateCity(2);
    expect(a.buildings.length === b.buildings.length && a.roadsV[0]?.pos === b.roadsV[0]?.pos).toBe(false);
  });

  it('produces a city worth driving', () => {
    const city = generateCity(1337);
    expect(city.buildings.length).toBeGreaterThan(150);
    expect(city.props.length).toBeGreaterThan(80);
    expect(city.blocks.length).toBeGreaterThan(60);
    expect(city.roadsV.length).toBeGreaterThan(8);
    expect(city.roadsH.length).toBeGreaterThan(8);
  });

  it('spawns the car on a free road slot', () => {
    for (const seed of [1, 42, 1337, 9001]) {
      const city = generateCity(seed);
      const { x, y } = city.spawn;
      expect(insideAnyBuilding(city, x, y)).toBe(false);

      for (const car of city.parkedCars) {
        const dx = Math.abs(car.x - x);
        const dy = Math.abs(car.y - y);
        expect(dx > CAR_BODY.halfLength + 2 || dy > CAR_BODY.halfWidth + 1.5).toBe(true);
      }
    }
  });

  it('keeps buildings on dry land', () => {
    const city = generateCity(7);
    for (const b of city.buildings) {
      expect(b.y + b.d / 2).toBeLessThan(city.beachY);
      expect(b.h).toBeGreaterThan(5);
    }
  });

  it('builds a connected lane graph', () => {
    const city = generateCity(1337);
    expect(city.lanes.nodes).toHaveLength(city.roadsV.length * city.roadsH.length);
    expect(city.lanes.edges.length).toBeGreaterThan(300);

    for (const edge of city.lanes.edges) {
      expect(edge.length).toBeGreaterThan(0);
      expect(city.lanes.nodes[edge.nodeFrom]).toBeDefined();
      expect(city.lanes.nodes[edge.nodeTo]).toBeDefined();
    }
  });

  it('places delivery balconies on camera-facing facades', () => {
    const city = generateCity(1337);
    expect(city.targets.length).toBeGreaterThan(50);

    const buildings = new Map(city.buildings.map((building) => [building.id, building]));

    for (const target of city.targets) {
      const building = buildings.get(target.buildingId);
      expect(building).toBeDefined();
      expect(building!.facade).toBe('s');
      expect(target.y).toBeCloseTo(building!.y + building!.d / 2 + DELIVERY.balconyOffset, 5);
      expect(target.z).toBeGreaterThanOrEqual(DELIVERY.targetHeightMin);
      expect(target.z).toBeLessThanOrEqual(DELIVERY.targetHeightMax);
      expect(target.z).toBeLessThanOrEqual(building!.h - 2);
    }
  });

  it('never overlaps two buildings from the same block row', () => {
    const city = generateCity(123);
    for (let i = 0; i < city.buildings.length; i++) {
      const a = city.buildings[i]!;
      for (let j = i + 1; j < city.buildings.length; j++) {
        const b = city.buildings[j]!;
        const overlapX = Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.01;
        const overlapY = Math.abs(a.y - b.y) < (a.d + b.d) / 2 - 0.01;
        expect(overlapX && overlapY).toBe(false);
      }
    }
  });

  it('keeps landmarks represented in every district', () => {
    for (const seed of [7, 123, 1337, 9001]) {
      const city = generateCity(seed);
      const landmarks = city.buildings.filter((building) => building.key.startsWith('lm.'));

      for (const district of ['strip', 'docks', 'heights'] as const) {
        const own = landmarks.filter((building) => building.district === district);
        expect(own.length).toBeGreaterThanOrEqual(4);
      }

      // Landmark silhouettes stay tall enough to read as special buildings.
      for (const landmark of landmarks) {
        expect(landmark.h).toBeGreaterThan(16);
      }
    }
  });

  it('shares the building palette between all districts', () => {
    const city = generateCity(1337);
    for (const district of ['strip', 'docks', 'heights'] as const) {
      const keys = new Set(
        city.buildings
          .filter((building) => building.district === district && building.key.startsWith('bld.'))
          .map((building) => building.key),
      );
      expect(keys.size).toBeGreaterThanOrEqual(6);
    }
  });

  it('uses district palettes and landmark props', () => {
    const city = generateCity(1337);
    const districts = new Set(city.blocks.map((block) => block.district));
    expect(districts.size).toBe(3);
    expect(city.props.some((prop) => prop.key === 'prp.roadsign.a')).toBe(true);
    expect(city.props.some((prop) => prop.key === 'prp.planter')).toBe(true);
    expect(city.props.some((prop) => prop.key === 'prp.palm.a')).toBe(true);
    expect(city.props.some((prop) => prop.key === 'prp.palm.b')).toBe(true);
    expect(city.props.some((prop) => prop.key === 'prp.palm.c')).toBe(true);
  });

  it('keeps the same facade at least 30 m apart', () => {
    const city = generateCity(1337);
    const buildings = city.buildings.filter((building) => building.key.startsWith('bld.'));

    for (let i = 0; i < buildings.length; i++) {
      for (let j = i + 1; j < buildings.length; j++) {
        const a = buildings[i]!;
        const b = buildings[j]!;
        if (a.key !== b.key) continue;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(30);
      }
    }
  });

  it('keeps regular and landmark type counts balanced after the landmark trim', () => {
    for (const seed of [7, 1337]) {
      const city = generateCity(seed);
      const counts = new Map<string, number>();
      for (const building of city.buildings) {
        counts.set(building.key, (counts.get(building.key) ?? 0) + 1);
      }
      expect(counts.size).toBe(15);

      const regular = [...counts.entries()].filter(([key]) => key.startsWith('bld.'));
      const landmarks = [...counts.entries()].filter(([key]) => key.startsWith('lm.'));
      expect(regular).toHaveLength(12);
      expect(landmarks).toHaveLength(3);

      const regularValues = regular.map(([, value]) => value);
      const landmarkValues = landmarks.map(([, value]) => value);
      expect(Math.max(...regularValues) - Math.min(...regularValues)).toBeLessThanOrEqual(4);
      expect(Math.max(...landmarkValues) - Math.min(...landmarkValues)).toBeLessThanOrEqual(2);

      // Landmarks were trimmed by ~30 % and their share redistributed.
      const landmarkTotal = landmarkValues.reduce((sum, value) => sum + value, 0);
      const regularTotal = regularValues.reduce((sum, value) => sum + value, 0);
      expect(landmarkTotal / 3).toBeLessThan(regularTotal / 12);
    }
  });

  it('keeps the eastern forest border symmetric with the west', () => {
    const city = generateCity(1337);
    const eastern = Math.max(...city.blocks.map((block) => block.x + block.w));
    const western = Math.min(...city.blocks.map((block) => block.x));

    // Both edges keep the tree line outside the wall and no city blocks past it.
    expect(eastern).toBeLessThan(city.size - 30);
    expect(eastern).toBeGreaterThan(city.size - 140);
    expect(western).toBeGreaterThan(30);
  });

  it('keeps small props on the sidewalk edge', () => {
    for (const seed of [7, 1337, 9001]) {
      const city = generateCity(seed);
      const small = city.props.filter(
        (prop) =>
          prop.key !== 'prp.barrier.a' &&
          prop.x > 40 &&
          prop.x < city.size - 40 &&
          prop.y > 40 &&
          prop.y < city.waterY - 40,
      );
      expect(small.length).toBeGreaterThan(100);

      for (const prop of small) {
        expect(onAnySidewalk(city, prop.x, prop.y)).toBe(true);
      }
    }
  });

  it('builds forest edges and blocked road ends with police', () => {
    const city = generateCity(1337);
    const forest = city.props.filter(
      (prop) =>
        (prop.key.startsWith('prp.palm.') || prop.key === 'prp.planter') &&
        (prop.x < 40 || prop.x > city.size - 40 || prop.y < 40),
    );
    expect(forest.length).toBeGreaterThan(100);
    expect(city.props.filter((prop) => prop.key === 'prp.barrier.a').length).toBeGreaterThan(20);
    expect(city.parkedCars.filter((car) => car.key === 'veh.police').length).toBeGreaterThan(10);

    const road = city.roadsV[0]!;
    const barrier = city.props.find(
      (prop) =>
        prop.key === 'prp.barrier.a' &&
        Math.abs(prop.y - 44) < 1 &&
        Math.abs(prop.x - road.pos) < road.width,
    );
    expect(barrier).toBeDefined();

    const cop = city.parkedCars.find(
      (car) => car.key === 'veh.police' && Math.abs(car.x - road.pos) < road.width && car.y < 44,
    );
    expect(cop).toBeDefined();
  });

  it('varies palm scale between -20% and +10%', () => {
    const city = generateCity(1337);
    const palms = city.props.filter((prop) => prop.key.startsWith('prp.palm.'));
    expect(palms.length).toBeGreaterThan(50);

    const scales = new Set<number>();
    for (const palm of palms) {
      const scale = palm.scale ?? 1;
      expect(scale).toBeGreaterThanOrEqual(0.8 - 1e-9);
      expect(scale).toBeLessThanOrEqual(1.1 + 1e-9);
      scales.add(Number(scale.toFixed(4)));
    }
    expect(scales.size).toBeGreaterThan(10);
  });

  it('keeps small props at least the clearance apart', () => {
    const city = generateCity(1337);
    const small = city.props.filter(
      (prop) =>
        prop.key !== 'prp.barrier.a' &&
        prop.x > 40 &&
        prop.x < city.size - 40 &&
        prop.y > 40 &&
        prop.y < city.waterY - 40,
    );

    let violation: string | null = null;

    outer: for (let i = 0; i < small.length; i++) {
      for (let j = i + 1; j < small.length; j++) {
        const a = small[i]!;
        const b = small[j]!;
        const sa = VISUALS[a.key].size;
        const sb = VISUALS[b.key].size;
        const clearance =
          (Math.max(sa.w, sa.d) / 2) * (a.scale ?? 1) +
          (Math.max(sb.w, sb.d) / 2) * (b.scale ?? 1) +
          CITY.propClearance;
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance < clearance - 1e-6) {
          violation = `${a.key} and ${b.key} are ${distance.toFixed(2)} m apart, need ${clearance.toFixed(2)}`;
          break outer;
        }
      }
    }

    expect(violation).toBeNull();
  });

  it('adds bins, traffic lights and stop signs at intersections', () => {
    const city = generateCity(1337);
    expect(city.props.some((prop) => prop.key === 'prp.bin.a')).toBe(true);
    expect(city.props.some((prop) => prop.key === 'prp.trafficlight.a')).toBe(true);
    expect(city.props.some((prop) => prop.key === 'prp.stopsign.a')).toBe(true);

    const signals = city.props.filter((prop) => prop.key === 'prp.trafficlight.a');
    for (const signal of signals) {
      const nearV = city.roadsV.some(
        (road) => Math.abs(Math.abs(signal.x - road.pos) - (road.width / 2 + 0.9)) < 0.01,
      );
      const nearH = city.roadsH.some(
        (road) => Math.abs(Math.abs(signal.y - road.pos) - (road.width / 2 + 0.9)) < 0.01,
      );
      expect(nearV && nearH).toBe(true);
    }

    const stops = city.props.filter((prop) => prop.key === 'prp.stopsign.a');
    for (const stop of stops) {
      const nearV = city.roadsV.some(
        (road) => Math.abs(Math.abs(stop.x - road.pos) - (road.width / 2 + 0.9)) < 0.01,
      );
      const nearH = city.roadsH.some(
        (road) => Math.abs(Math.abs(stop.y - road.pos) - (road.width / 2 + 0.9)) < 0.01,
      );
      expect(nearV && nearH).toBe(true);

      // Never on the same corner as a traffic light.
      for (const signal of signals) {
        expect(Math.hypot(stop.x - signal.x, stop.y - signal.y)).toBeGreaterThan(2.2);
      }
    }
  });
});
