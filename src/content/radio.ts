export type RadioId = 1 | 2 | 3;

export interface RadioDef {
  id: RadioId;
  nameKey: string;
  buffKey: string;
  /** Screen tint washed over the world while the station is active. */
  tint: number;
  bpm: number;
  /** Multipliers applied on top of permanent upgrades. 1 = no change. */
  speed: number;
  accel: number;
  grip: number;
  steer: number;
  /** Damage taken by the player. Rock is more forgiving while ramming. */
  damageTaken: number;
  /** Extra impulse pushed into traffic/police on a ram, m/s per impact m/s. */
  ramPush: number;
}

/**
 * Tactical radio stations (GDD §6). The buff is always active and works even
 * when the player mutes the sound — muting must never be a gameplay penalty.
 */
export const RADIO: Record<RadioId, RadioDef> = {
  1: {
    id: 1,
    nameKey: 'radio.station.1',
    buffKey: 'radio.buff.1',
    tint: 0x00f0ff,
    bpm: 100,
    speed: 1.25,
    accel: 1.25,
    grip: 1,
    steer: 1,
    damageTaken: 1,
    ramPush: 0,
  },
  2: {
    id: 2,
    nameKey: 'radio.station.2',
    buffKey: 'radio.buff.2',
    tint: 0xff7b00,
    bpm: 112,
    speed: 1,
    accel: 1,
    grip: 1.4,
    steer: 1.15,
    damageTaken: 1,
    ramPush: 0,
  },
  3: {
    id: 3,
    nameKey: 'radio.station.3',
    buffKey: 'radio.buff.3',
    tint: 0xff2a44,
    bpm: 140,
    speed: 1,
    accel: 1,
    grip: 1,
    steer: 1,
    damageTaken: 0.6,
    ramPush: 0.55,
  },
};

export const RADIO_IDS: readonly RadioId[] = [1, 2, 3];

export function isRadioId(value: unknown): value is RadioId {
  return value === 1 || value === 2 || value === 3;
}

export function radioDef(id: RadioId): RadioDef {
  return RADIO[id];
}

/** Cycles 1 → 2 → 3 → 1; used by the touch radio widget. */
export function nextRadio(id: RadioId): RadioId {
  return id === 1 ? 2 : id === 2 ? 3 : 1;
}
