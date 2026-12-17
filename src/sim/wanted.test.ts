import { describe, expect, it } from 'vitest';
import { WANTED } from '../content/balance';
import { coolDownHeat, removeStar, starsForHeat } from './wanted';

describe('wanted level', () => {
  it('maps heat to five wanted stars', () => {
    expect(starsForHeat(0)).toBe(0);
    expect(starsForHeat(WANTED.thresholds[0] - 1)).toBe(0);
    for (let i = 0; i < WANTED.thresholds.length; i++) {
      expect(starsForHeat(WANTED.thresholds[i]!)).toBe(i + 1);
    }
    expect(starsForHeat(100)).toBe(6);
  });

  it('follows the delivery schedule', () => {
    const schedule: ReadonlyArray<readonly [number, number]> = [
      [2, 1],
      [5, 2],
      [8, 3],
      [12, 4],
      [16, 5],
      [20, 6],
    ];
    for (const [deliveries, stars] of schedule) {
      expect(starsForHeat(deliveries * WANTED.heatPerDelivery)).toBe(stars);
    }
  });

  it('freezes heat decay while a cop is visible', () => {
    expect(coolDownHeat(20, 1, 99, 70)).toBe(20);
    expect(coolDownHeat(20, 1, 99, 200)).toBeLessThan(20);
  });

  it('drops exactly one wanted star', () => {
    for (let i = 1; i <= WANTED.thresholds.length; i++) {
      const heat = WANTED.thresholds[i - 1]! + 1;
      expect(starsForHeat(heat)).toBe(i);
      expect(starsForHeat(removeStar(heat))).toBe(i - 1);
    }
    expect(removeStar(0)).toBe(0);
  });

  it('does not cool down while a cop is close or the player is active', () => {
    expect(coolDownHeat(50, 1, 10, 10)).toBe(50);
    expect(coolDownHeat(50, 1, 2, 200)).toBe(50);
  });

  it('decays after the delay when no cop is near', () => {
    const heat = coolDownHeat(50, 2, WANTED.decayDelay + 1, 200);
    expect(heat).toBeCloseTo(50 - WANTED.decayPerSecond * 2, 6);
    expect(coolDownHeat(1, 10, 99, 200)).toBe(0);
  });
});
