/** Which destruction sample a broken prop should use. */
export type PropBreakSound = 'palm' | 'light' | 'default';

const LIGHT_KEYS = new Set(['prp.light.a', 'prp.trafficlight.a', 'prp.stopsign.a']);

export function propBreakSound(key: string): PropBreakSound {
  if (key.startsWith('prp.palm.') || key === 'prp.planter') return 'palm';
  if (LIGHT_KEYS.has(key)) return 'light';
  return 'default';
}
