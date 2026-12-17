import { describe, expect, it } from 'vitest';
import { ATLASES } from '../assets/manifest';
import { VISUALS, type VisualKey } from './visuals';

const GROUND_KEYS = [
  'gnd.road.asphalt',
  'gnd.road.straight',
  'gnd.road.corner',
  'gnd.road.cross',
  'gnd.road.crosswalk',
  'gnd.sidewalk',
  'gnd.plaza',
  'gnd.grass',
  'gnd.sand',
  'gnd.water',
] as const satisfies readonly VisualKey[];

describe('ground visuals', () => {
  it('has a manifest entry for every real ground texture', () => {
    const loaded = new Set(ATLASES.map((atlas) => atlas.key));

    for (const [key, def] of Object.entries(VISUALS)) {
      if (def.kind !== 'ground') continue;
      if (!('real' in def) || !def.real) continue;
      expect(loaded.has(def.real.atlas), `${key} -> ${def.real.atlas}`).toBe(true);
    }
  });

  it('has a manifest entry for every real atlas texture', () => {
    const loaded = new Set(ATLASES.map((atlas) => atlas.key));

    for (const [key, def] of Object.entries(VISUALS)) {
      if (!('real' in def) || !def.real) continue;
      if (def.real.atlas) {
        expect(loaded.has(def.real.atlas), `${key} -> ${def.real.atlas}`).toBe(true);
      }
      if ('dayAtlas' in def.real && def.real.dayAtlas) {
        expect(loaded.has(def.real.dayAtlas), `${key} -> ${def.real.dayAtlas}`).toBe(true);
      }
    }
  });

  it('keeps the road set on the 8 m module', () => {
    for (const key of GROUND_KEYS) {
      expect(VISUALS[key].size).toEqual({ w: 8, d: 8, h: 0 });
    }
  });
});
