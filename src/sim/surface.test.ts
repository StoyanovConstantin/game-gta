import { describe, expect, it } from 'vitest';
import { SURFACE } from '../content/balance';
import { generateCity } from './citygen';
import { isOnRoad, offRoadAccelScale, offRoadSpeedScale } from './surface';

describe('road surface', () => {
  it('recognises asphalt and penalises the pavement', () => {
    const city = generateCity(1337);
    const road = city.roadsV[0]!;
    const betweenH = (city.roadsH[0]!.pos + city.roadsH[1]!.pos) / 2;

    expect(isOnRoad(city, road.pos, betweenH)).toBe(true);
    expect(offRoadSpeedScale(city, road.pos, betweenH)).toBe(1);
    expect(offRoadAccelScale(city, road.pos, betweenH)).toBe(1);

    const pavement = road.pos + road.width / 2 + 5;
    expect(isOnRoad(city, pavement, betweenH)).toBe(false);
    expect(offRoadSpeedScale(city, pavement, betweenH)).toBe(SURFACE.offRoadSpeed);
    expect(offRoadAccelScale(city, pavement, betweenH)).toBe(SURFACE.offRoadAccel);
  });

  it('treats the beach as off-road', () => {
    const city = generateCity(1337);
    expect(isOnRoad(city, 600, city.beachY + 10)).toBe(false);
  });
});
