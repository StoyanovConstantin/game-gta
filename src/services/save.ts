import type { UpgradeLevels } from '../content/balance';
import { DEFAULT_SKIN, SKIN_IDS, isSkinId, type SkinId } from '../content/skins';
import type { IPlatform } from '../platform/types';

export type UpgradeState = UpgradeLevels;

export interface BestState {
  cash: number;
  deliveries: number;
  combo: number;
}

export interface SaveV1 {
  version: 1;
  cash: number;
  upgrades: UpgradeState;
  best: BestState;
  radio: 1 | 2 | 3;
  /** Equipped player-car skin. */
  skin: SkinId;
  /** Skins bought with cash; the default skin is always owned. */
  ownedSkins: SkinId[];
  tutorialDone: boolean;
  runs: number;
}

export const DEFAULT_SAVE: SaveV1 = {
  version: 1,
  cash: 0,
  upgrades: {
    engine: 0,
    tires: 0,
    armor: 0,
    throw: 0,
    nitro: 0,
    minimap: 0,
  },
  best: { cash: 0, deliveries: 0, combo: 0 },
  radio: 1,
  skin: DEFAULT_SKIN,
  ownedSkins: [DEFAULT_SKIN],
  tutorialDone: false,
  runs: 0,
};

/** Local mirror: cloud writes can fail or be skipped for guests. */
export const LOCAL_SAVE_KEY = 'sc.save.v1';

const SAVE_WRITE_DEBOUNCE_MS = 400;

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** SaveV1 has no index signature, but the platform API works with plain records. */
function toRecord(save: SaveV1): Record<string, unknown> {
  return Object.assign({} as Record<string, unknown>, save);
}

function levelOr(value: unknown): number {
  return Math.max(0, Math.min(5, Math.round(numberOr(value, 0))));
}

/** Valid skins only, in catalog order, always including the default skin. */
function ownedSkinsOr(value: unknown): SkinId[] {
  const raw = Array.isArray(value) ? value.filter(isSkinId) : [];
  return SKIN_IDS.filter((id) => id === DEFAULT_SKIN || raw.includes(id));
}

/** Unknown or unowned skins fall back to the default livery. */
function skinOr(value: unknown, owned: readonly SkinId[]): SkinId {
  return isSkinId(value) && owned.includes(value) ? value : DEFAULT_SKIN;
}

/** Pure migration: never throws, always returns a valid save. */
export function migrateSave(raw: unknown): SaveV1 {
  if (!raw || typeof raw !== 'object') return structuredClone(DEFAULT_SAVE);
  const source = raw as Record<string, unknown>;
  const upgrades = (source['upgrades'] ?? {}) as Record<string, unknown>;
  const best = (source['best'] ?? {}) as Record<string, unknown>;
  const radio = source['radio'];
  const ownedSkins = ownedSkinsOr(source['ownedSkins']);

  return {
    version: 1,
    cash: Math.max(0, Math.round(numberOr(source['cash'], 0))),
    upgrades: {
      engine: levelOr(upgrades['engine']),
      tires: levelOr(upgrades['tires']),
      armor: levelOr(upgrades['armor']),
      throw: levelOr(upgrades['throw']),
      nitro: levelOr(upgrades['nitro']),
      minimap: levelOr(upgrades['minimap']),
    },
    best: {
      cash: Math.max(0, Math.round(numberOr(best['cash'], 0))),
      deliveries: Math.max(0, Math.round(numberOr(best['deliveries'], 0))),
      combo: Math.max(0, Math.round(numberOr(best['combo'], 0))),
    },
    radio: radio === 2 || radio === 3 ? radio : 1,
    skin: skinOr(source['skin'], ownedSkins),
    ownedSkins,
    tutorialDone: source['tutorialDone'] === true,
    runs: Math.max(0, Math.round(numberOr(source['runs'], 0))),
  };
}

/**
 * Merges the local mirror with the cloud save after a first login.
 *
 * Cash is not monotonic (it gets spent), so it is taken from the more played
 * save instead of `max`. Permanent upgrades and personal bests are merged with
 * `max` — losing a paid upgrade is worse than a rare free level.
 */
export function mergeSaves(first: SaveV1, second: SaveV1): SaveV1 {
  const newer =
    second.runs > first.runs
      ? second
      : second.runs < first.runs
        ? first
        : second.cash > first.cash
          ? second
          : first;

  // Owned skins are permanent purchases, so they are unioned; the equipped
  // livery comes from the more played copy when it is actually owned.
  const ownedSkins = SKIN_IDS.filter(
    (id) => first.ownedSkins.includes(id) || second.ownedSkins.includes(id),
  );
  const skin = ownedSkins.includes(newer.skin) ? newer.skin : DEFAULT_SKIN;

  return {
    version: 1,
    cash: newer.cash,
    upgrades: {
      engine: Math.max(first.upgrades.engine, second.upgrades.engine),
      tires: Math.max(first.upgrades.tires, second.upgrades.tires),
      armor: Math.max(first.upgrades.armor, second.upgrades.armor),
      throw: Math.max(first.upgrades.throw, second.upgrades.throw),
      nitro: Math.max(first.upgrades.nitro, second.upgrades.nitro),
      minimap: Math.max(first.upgrades.minimap, second.upgrades.minimap),
    },
    best: {
      cash: Math.max(first.best.cash, second.best.cash),
      deliveries: Math.max(first.best.deliveries, second.best.deliveries),
      combo: Math.max(first.best.combo, second.best.combo),
    },
    radio: newer.radio,
    skin,
    ownedSkins,
    tutorialDone: first.tutorialDone || second.tutorialDone,
    runs: Math.max(first.runs, second.runs),
  };
}

export class SaveService {
  private data: SaveV1 = structuredClone(DEFAULT_SAVE);
  private timer: number | null = null;
  private authorized = false;

  constructor(private readonly platform: IPlatform) {}

  get value(): Readonly<SaveV1> {
    return this.data;
  }

  get isAuthorized(): boolean {
    return this.authorized;
  }

  get playerName(): string {
    return this.authorized ? this.platform.getPlayerName() : 'Guest';
  }

  async load(): Promise<void> {
    this.authorized = this.platform.isAuthorized();
    const local = this.readLocal();

    let cloud: Record<string, unknown> | null = null;
    try {
      cloud = await this.platform.loadCloudData();
    } catch (error) {
      console.warn('[sunset] cloud load failed, keeping local save', error);
    }

    this.data = mergeSaves(migrateSave(local), migrateSave(cloud));
    this.writeLocal();
  }

  /** Opens the platform login dialog, then merges cloud and local progress. */
  async login(): Promise<boolean> {
    const ok = await this.platform.login();
    if (!ok) return false;

    this.authorized = true;
    try {
      const cloud = await this.platform.loadCloudData();
      if (cloud) this.data = mergeSaves(this.data, migrateSave(cloud));
    } catch (error) {
      console.warn('[sunset] cloud merge failed after login', error);
    }

    await this.flush();
    return true;
  }

  update(patch: Partial<SaveV1>): void {
    this.data = { ...this.data, ...patch };
    this.writeLocal();
    this.scheduleCloud();
  }

  async flush(): Promise<void> {
    this.cancelTimer();
    this.writeLocal();
    await this.platform.saveCloudData(toRecord(this.data), true);
  }

  async reset(): Promise<void> {
    this.data = structuredClone(DEFAULT_SAVE);
    await this.flush();
  }

  dispose(): void {
    this.cancelTimer();
  }

  private readLocal(): unknown {
    try {
      const raw = this.platform.getStorage().getItem(LOCAL_SAVE_KEY);
      return raw ? (JSON.parse(raw) as unknown) : null;
    } catch {
      return null;
    }
  }

  private writeLocal(): void {
    try {
      this.platform.getStorage().setItem(LOCAL_SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // storage disabled: cloud remains the only copy
    }
  }

  private scheduleCloud(): void {
    this.cancelTimer();
    this.timer = window.setTimeout(() => {
      this.timer = null;
      void this.platform.saveCloudData(toRecord(this.data), false);
    }, SAVE_WRITE_DEBOUNCE_MS);
  }

  private cancelTimer(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
  }
}
