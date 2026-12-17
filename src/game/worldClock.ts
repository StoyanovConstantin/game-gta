import { CYCLE_SECONDS, START_PHASE } from '../content/daylight';

const STORAGE_KEY = 'sc.world.v1';

/**
 * Persistent world time. It advances only while a run is active, so sitting in
 * menus does not fast-forward the city. The phase survives page reloads via
 * localStorage; no save-schema migration is needed for a cosmetic clock.
 */
class WorldClock {
  private value = START_PHASE;
  private sinceSave = 0;

  constructor() {
    this.load();
  }

  get phase(): number {
    return this.value;
  }

  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.value = (this.value + dt / CYCLE_SECONDS) % 1;
    this.sinceSave += dt;
    if (this.sinceSave >= 10) {
      this.sinceSave = 0;
      this.save();
    }
  }

  set(phase: number): void {
    this.value = ((phase % 1) + 1) % 1;
    this.save();
  }

  flush(): void {
    this.sinceSave = 0;
    this.save();
  }

  private load(): void {
    try {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed < 1) this.value = parsed;
    } catch {
      // Storage can be unavailable in private mode; the clock still works.
    }
  }

  private save(): void {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, String(this.value));
    } catch {
      // Ignore quota/privacy failures.
    }
  }
}

export const worldClock = new WorldClock();
