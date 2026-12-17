import { describe, expect, it } from 'vitest';
import { sampleMenuSky } from './menuSky';

describe('menu sky cycle', () => {
  it('opens on the sunset palette', () => {
    const s = sampleMenuSky(0.25);
    expect(s.topLeft).toBe(0x0a0512);
    expect(s.topRight).toBe(0x12081f);
    expect(s.bottomLeft).toBe(0xff7b00);
    expect(s.bottomRight).toBe(0xff2a85);
    expect(s.night).toBeCloseTo(0.3, 5);
    expect(s.moonAlpha).toBe(0);
  });

  it('is bright and dims the neon at noon', () => {
    const s = sampleMenuSky(0);
    expect(s.night).toBe(0);
    expect(s.sunAlpha).toBe(1);
    expect(s.neon).toBeCloseTo(0.25, 5);
    expect(s.topLeft).toBe(0x1c5c9c);
  });

  it('switches to the moon and full night', () => {
    const s = sampleMenuSky(0.5);
    expect(s.night).toBe(1);
    expect(s.sunAlpha).toBe(0);
    expect(s.moonAlpha).toBe(1);
    expect(s.neon).toBe(1);
  });

  it('shows dawn colours', () => {
    const s = sampleMenuSky(0.75);
    expect(s.topLeft).toBe(0x201636);
    expect(s.bottomLeft).toBe(0xff9a8c);
    expect(s.bottomRight).toBe(0xffc48a);
    expect(s.moonAlpha).toBeCloseTo(0.15, 5);
  });

  it('interpolates smoothly and keeps integer colours', () => {
    const a = sampleMenuSky(0.3);
    const b = sampleMenuSky(0.4);
    expect(b.night).toBeGreaterThan(a.night);
    expect(b.sunAlpha).toBeLessThan(a.sunAlpha);
    expect(b.moonAlpha).toBeGreaterThan(a.moonAlpha);
    expect(Number.isInteger(b.topLeft)).toBe(true);
    expect(Number.isInteger(b.ground)).toBe(true);
  });

  it('wraps around the loop', () => {
    expect(sampleMenuSky(-0.25)).toEqual(sampleMenuSky(0.75));
    expect(sampleMenuSky(1)).toEqual(sampleMenuSky(0));
  });
});
