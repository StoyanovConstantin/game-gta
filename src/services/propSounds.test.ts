import { describe, expect, it } from 'vitest';
import { propBreakSound } from './propSounds';

describe('prop break sound mapping', () => {
  it('uses the palm sample for palms and planters', () => {
    expect(propBreakSound('prp.palm.a')).toBe('palm');
    expect(propBreakSound('prp.palm.b')).toBe('palm');
    expect(propBreakSound('prp.palm.c')).toBe('palm');
    expect(propBreakSound('prp.planter')).toBe('palm');
  });

  it('uses the light sample for lamps, traffic lights and stop signs', () => {
    expect(propBreakSound('prp.light.a')).toBe('light');
    expect(propBreakSound('prp.trafficlight.a')).toBe('light');
    expect(propBreakSound('prp.stopsign.a')).toBe('light');
  });

  it('keeps the default sample for everything else', () => {
    expect(propBreakSound('prp.bench.a')).toBe('default');
    expect(propBreakSound('prp.hydrant.a')).toBe('default');
    expect(propBreakSound('prp.palm')).toBe('default');
  });
});
