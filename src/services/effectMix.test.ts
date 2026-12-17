import { describe, expect, it } from 'vitest';
import { sirenLevel, sirenWeights, skidLevel, skidWeights } from './effectMix';

describe('effect crossfades', () => {
  it('starts on the small skid and ends on the big one', () => {
    expect(skidWeights(0)).toEqual({ small: 1, big: 0 });
    const full = skidWeights(1);
    expect(full.small).toBeCloseTo(0, 6);
    expect(full.big).toBeCloseTo(1, 6);
  });

  it('keeps skid power constant while blending', () => {
    for (let value = 0; value <= 1.0001; value += 0.01) {
      const { small, big } = skidWeights(value);
      expect(small * small + big * big).toBeCloseTo(1, 6);
      expect(small).toBeGreaterThanOrEqual(0);
      expect(big).toBeGreaterThanOrEqual(0);
    }
    const middle = skidWeights(0.65);
    expect(middle.small).toBeCloseTo(Math.SQRT1_2, 4);
    expect(middle.big).toBeCloseTo(Math.SQRT1_2, 4);
  });

  it('starts on the far siren and ends on the close one', () => {
    expect(sirenWeights(0)).toEqual({ far: 1, close: 0 });
    const full = sirenWeights(1);
    expect(full.far).toBeCloseTo(0, 6);
    expect(full.close).toBeCloseTo(1, 6);
  });

  it('keeps siren power constant while blending', () => {
    for (let value = 0; value <= 1.0001; value += 0.01) {
      const { far, close } = sirenWeights(value);
      expect(far * far + close * close).toBeCloseTo(1, 6);
    }
  });

  it('clamps the bus levels to 0..1', () => {
    expect(skidLevel(-2)).toBe(0);
    expect(skidLevel(2)).toBe(1);
    expect(skidLevel(Number.NaN)).toBe(0);
    expect(sirenLevel(-1)).toBe(0);
    expect(sirenLevel(0.4)).toBeCloseTo(0.4, 6);
    expect(sirenLevel(3)).toBe(1);
  });
});
