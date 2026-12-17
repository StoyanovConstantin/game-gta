import { describe, expect, it } from 'vitest';
import {
  QualityService,
  effectiveQuality,
  initialRenderScale,
  nextRenderScale,
  type DeviceProfile,
} from './quality';

const desktop: DeviceProfile = { cores: 16, memoryGb: 16, touch: false, dpr: 1 };
const phone: DeviceProfile = { cores: 4, memoryGb: 3, touch: true, dpr: 3 };
const weak: DeviceProfile = { cores: 2, memoryGb: 2, touch: true, dpr: 2 };

describe('quality', () => {
  it('auto picks low on weak phones and high on desktop', () => {
    expect(effectiveQuality('auto', phone)).toBe('low');
    expect(effectiveQuality('auto', weak)).toBe('low');
    expect(effectiveQuality('auto', desktop)).toBe('high');
    expect(effectiveQuality('high', weak)).toBe('high');
    expect(effectiveQuality('low', desktop)).toBe('low');
  });

  it('high uses DPR up to 1.5 and low starts at 0.85', () => {
    expect(initialRenderScale('high', desktop)).toBe(1);
    expect(initialRenderScale('high', { ...desktop, dpr: 1.25 })).toBe(1.25);
    expect(initialRenderScale('high', { ...desktop, dpr: 3 })).toBe(1.5);
    expect(initialRenderScale('low', phone)).toBe(0.85);
  });

  it('low drops resolution under 40 FPS and recovers above 55', () => {
    expect(nextRenderScale(0.85, 30, true)).toBeCloseTo(0.75, 6);
    expect(nextRenderScale(0.6, 20, true)).toBe(0.6);
    expect(nextRenderScale(0.7, 60, true)).toBeCloseTo(0.75, 6);
    expect(nextRenderScale(1, 60, true)).toBe(1);
    expect(nextRenderScale(0.85, 30, false)).toBe(0.85);
  });

  it('service reacts to a settings change', () => {
    const service = new QualityService('high', desktop);
    expect(service.current).toBe('high');
    expect(service.adaptive).toBe(false);

    service.setSetting('low');
    expect(service.current).toBe('low');
    expect(service.adaptive).toBe(true);
    expect(service.renderScale).toBe(0.85);
  });
});
