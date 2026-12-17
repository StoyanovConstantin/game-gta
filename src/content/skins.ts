import type { VisualKey } from './visuals';

/**
 * Cosmetic player-car liveries. Skins never change handling: they only pick a
 * different visual key for the player's car, so the sim stays untouched.
 */
export type SkinId = 'classic' | 'sunset' | 'neon' | 'midnight';

export interface SkinDef {
  id: SkinId;
  visual: VisualKey;
  /** i18n key with the display name. */
  nameKey: string;
}

export const SKINS: readonly SkinDef[] = [
  { id: 'classic', visual: 'veh.player', nameKey: 'skin.classic' },
  { id: 'sunset', visual: 'veh.player.sunset', nameKey: 'skin.sunset' },
  { id: 'neon', visual: 'veh.player.neon', nameKey: 'skin.neon' },
  { id: 'midnight', visual: 'veh.player.midnight', nameKey: 'skin.midnight' },
];

export const SKIN_IDS: readonly SkinId[] = SKINS.map((skin) => skin.id);

export const DEFAULT_SKIN: SkinId = 'classic';

/** Every purchasable skin costs the same, by design. */
export const SKIN_PRICE = 10_000;

export function isSkinId(value: unknown): value is SkinId {
  return typeof value === 'string' && (SKIN_IDS as readonly string[]).includes(value);
}

export function skinDef(id: SkinId): SkinDef {
  return SKINS.find((skin) => skin.id === id) ?? SKINS[0]!;
}

export function skinVisual(id: SkinId): VisualKey {
  return skinDef(id).visual;
}
