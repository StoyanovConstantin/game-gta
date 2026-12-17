import { describe, expect, it } from 'vitest';
import { parseSafeAreaOverride, readSafeArea } from './safeArea';

describe('safe area', () => {
  it('parses four CSS-pixel insets', () => {
    expect(parseSafeAreaOverride('0,44,21,44')).toEqual({
      top: 0,
      right: 44,
      bottom: 21,
      left: 44,
    });
  });

  it('applies a single value to every side', () => {
    expect(parseSafeAreaOverride('32')).toEqual({
      top: 32,
      right: 32,
      bottom: 32,
      left: 32,
    });
  });

  it('rejects missing or malformed overrides', () => {
    expect(parseSafeAreaOverride(null)).toBeNull();
    expect(parseSafeAreaOverride('')).toBeNull();
    expect(parseSafeAreaOverride('x')).toBeNull();
    expect(parseSafeAreaOverride('-4,0,0,0')).toBeNull();
  });

  it('returns an empty area outside a browser', () => {
    expect(readSafeArea()).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });
});
