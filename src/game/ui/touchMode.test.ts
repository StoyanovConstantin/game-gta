import { describe, expect, it } from 'vitest';
import { hasCoarsePointer, resolveTouchMode } from './touchMode';

describe('touch HUD mode', () => {
  it('lets the URL flag override the pointer type', () => {
    expect(resolveTouchMode('1', false)).toBe(true);
    expect(resolveTouchMode('0', true)).toBe(false);
  });

  it('auto-detects the primary pointer type without a flag', () => {
    expect(resolveTouchMode(null, true)).toBe(true);
    expect(resolveTouchMode(null, false)).toBe(false);
  });

  it('reports no coarse pointer outside a browser', () => {
    expect(hasCoarsePointer()).toBe(false);
  });
});
