import type { VisualKey } from '../content/visuals';
import type { StaticGrid } from './collision';
import type { LaneGraph } from './lanes';

export type CityDistrict = 'strip' | 'docks' | 'heights';

/** 'v' = road running north-south at x = pos. 'h' = road running west-east at y = pos. */
export type RoadAxis = 'v' | 'h';

export interface CityRoad {
  axis: RoadAxis;
  pos: number;
  width: number;
  major: boolean;
}

/** Interior of a block, already inset by road half-width and sidewalk. */
export interface CityBlock {
  x: number;
  y: number;
  w: number;
  h: number;
  district: CityDistrict;
  kind: 'built' | 'park';
}

/** Which side of the building looks at a street. The camera sees south walls. */
export type FacadeSide = 'n' | 's';

export interface CityBuilding {
  id: number;
  /** Footprint center. */
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
  key: VisualKey;
  district: CityDistrict;
  facade: FacadeSide;
  /** True for the 4-per-district whole-block landmark plazas. */
  landmark?: boolean;
}

export interface CityProp {
  id: number;
  x: number;
  y: number;
  key: VisualKey;
  angle: number;
  /** Uniform visual scale; palms vary from -20 % to +10 %. */
  scale?: number;
  /** Smashed street furniture stays in the array but is no longer drawn. */
  broken?: boolean;
  /** Optional painter's-algorithm base (rooftop props render above their building). */
  depthY?: number;
}

export interface ParkedCar {
  id: number;
  x: number;
  y: number;
  angle: number;
  key: VisualKey;
}

/** Delivery balcony on a street-facing facade. `z` is height above ground. */
export interface CityTarget {
  id: number;
  buildingId: number;
  x: number;
  y: number;
  z: number;
}

export interface City {
  seed: number;
  size: number;
  roadsV: CityRoad[];
  roadsH: CityRoad[];
  lanes: LaneGraph;
  blocks: CityBlock[];
  buildings: CityBuilding[];
  props: CityProp[];
  parkedCars: ParkedCar[];
  targets: CityTarget[];
  colliders: StaticGrid;
  spawn: { x: number; y: number; angle: number };
  /** Ground turns to sand here. */
  beachY: number;
  /** Water starts here; also the southern world wall. */
  waterY: number;
}
