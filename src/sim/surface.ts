import { SURFACE } from '../content/balance';
import type { City } from './city';

/** True when the car centre is on an asphalt lane (roads are exempt from the penalty). */
export function isOnRoad(city: City, x: number, y: number): boolean {
  for (const road of city.roadsV) {
    if (Math.abs(x - road.pos) <= road.width / 2 + SURFACE.roadMargin) return true;
  }
  for (const road of city.roadsH) {
    if (Math.abs(y - road.pos) <= road.width / 2 + SURFACE.roadMargin) return true;
  }
  return false;
}

export function offRoadSpeedScale(city: City, x: number, y: number): number {
  return isOnRoad(city, x, y) ? 1 : SURFACE.offRoadSpeed;
}

export function offRoadAccelScale(city: City, x: number, y: number): number {
  return isOnRoad(city, x, y) ? 1 : SURFACE.offRoadAccel;
}
