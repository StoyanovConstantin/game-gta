import { describe, expect, it } from 'vitest';
import { clockLabel, phaseName, sampleDaylight, START_PHASE } from './daylight';

describe('daylight sampling', () => {
  it('starts at sunset with the neon building set', () => {
    const sample = sampleDaylight(START_PHASE);
    expect(sample.variant).toBe('night');
    expect(sample.ground).toEqual({
      road: 0x8f89ad,
      sidewalk: 0x9a93b6,
      plaza: 0xc9bce8,
      grass: 0xc8d6c0,
      sand: 0xe0c8b4,
      water: 0xbfe4ec,
    });
    expect(sample.darkness).toBeCloseTo(0.04, 5);
  });

  it('uses day art and the brightest grade at noon', () => {
    const sample = sampleDaylight(0);
    expect(sample.variant).toBe('day');
    expect(sample.grade.brightness).toBeCloseTo(1.06, 5);
    expect(sample.darkness).toBe(0);
    expect(sample.lights).toBe(0);
    expect(sample.clock).toBe('12:00');
    expect(sample.label).toBe('DAY 12:00');
  });

  it('turns the street lights on in the evening and off before day art returns', () => {
    expect(sampleDaylight(0).lights).toBe(0); // 12:00
    expect(sampleDaylight(0.2).lights).toBe(0); // 16:48: buildings switch, lamps still off
    expect(sampleDaylight(5 / 24).lights).toBe(0); // 17:00: switch-on starts
    expect(sampleDaylight(6 / 24).lights).toBeCloseTo(0.5, 5); // 18:00: half
    expect(sampleDaylight(7 / 24).lights).toBe(1); // 19:00: full
    expect(sampleDaylight(0.5).lights).toBe(1); // 00:00
    expect(sampleDaylight(15.5 / 24).lights).toBe(1); // 03:30: fade-out starts
    expect(sampleDaylight(16.5 / 24).lights).toBeCloseTo(0.5, 5); // 04:30
    expect(sampleDaylight(17.5 / 24).lights).toBe(0); // 05:30: off
    expect(sampleDaylight(0.75).lights).toBe(0); // 06:00: day art, no lights
  });

  it('uses night art, the darkest grade and the blue overlay at midnight', () => {
    const sample = sampleDaylight(0.5);
    expect(sample.variant).toBe('night');
    expect(sample.grade.brightness).toBeCloseTo(0.95, 5);
    expect(sample.darkness).toBeCloseTo(0.24, 5);
    expect(sample.label).toBe('NIGHT 00:00');
  });

  it('switches to day art before dawn', () => {
    expect(sampleDaylight(0.71).variant).toBe('night');
    expect(sampleDaylight(0.72).variant).toBe('day');
    expect(phaseName(0.75)).toBe('DAWN');
  });

  it('interpolates smoothly between keyframes', () => {
    const noon = sampleDaylight(0);
    const dusk = sampleDaylight(0.125);
    const sunset = sampleDaylight(0.25);

    expect(dusk.grade.brightness).toBeLessThan(noon.grade.brightness);
    expect(dusk.grade.brightness).toBeGreaterThan(sunset.grade.brightness);
    expect(dusk.darkness).toBeGreaterThan(noon.darkness);
    expect(dusk.darkness).toBeLessThan(sunset.darkness);
  });

  it('wraps phase values around the cycle', () => {
    expect(sampleDaylight(-0.25)).toEqual(sampleDaylight(0.75));
    expect(sampleDaylight(1)).toEqual(sampleDaylight(0));
  });

  it('formats an in-world clock', () => {
    expect(clockLabel(0)).toBe('12:00');
    expect(clockLabel(0.25)).toBe('18:00');
    expect(clockLabel(0.5)).toBe('00:00');
    expect(clockLabel(0.75)).toBe('06:00');
  });
});
