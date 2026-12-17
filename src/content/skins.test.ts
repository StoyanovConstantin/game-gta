import { describe, expect, it } from 'vitest';
import { SKINS, SKIN_IDS, SKIN_PRICE, isSkinId, skinVisual } from './skins';
import { VISUALS } from './visuals';

describe('player skins', () => {
  it('has unique ids and a real visual key for every skin', () => {
    expect(new Set(SKIN_IDS).size).toBe(SKIN_IDS.length);
    for (const skin of SKINS) {
      expect(VISUALS[skin.visual]).toBeDefined();
      expect(skinVisual(skin.id)).toBe(skin.visual);
    }
  });

  it('uses one fixed price for all skins', () => {
    expect(SKIN_PRICE).toBe(10_000);
  });

  it('validates skin ids from saves', () => {
    expect(isSkinId('neon')).toBe(true);
    expect(isSkinId('unknown')).toBe(false);
    expect(isSkinId(42)).toBe(false);
  });
});
