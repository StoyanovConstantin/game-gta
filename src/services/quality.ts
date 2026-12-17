import type { Quality } from './settings';

export type EffectiveQuality = 'low' | 'high';

export interface DeviceProfile {
  cores: number;
  memoryGb: number;
  touch: boolean;
  dpr: number;
}

/** Reads what the browser is willing to tell us, with safe fallbacks. */
export function detectDeviceProfile(): DeviceProfile {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    cores: Math.max(1, nav.hardwareConcurrency || 4),
    memoryGb: nav.deviceMemory ?? 4,
    touch: (nav.maxTouchPoints ?? 0) > 0,
    dpr: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
  };
}

/**
 * Auto picks Low on budget phones and High everywhere else. Touch alone is not
 * a reason to downgrade — modern tablets are fast — so cores/memory decide.
 */
export function effectiveQuality(setting: Quality, profile: DeviceProfile): EffectiveQuality {
  if (setting === 'low') return 'low';
  if (setting === 'high') return 'high';
  if (profile.cores <= 2 || profile.memoryGb <= 2) return 'low';
  if (profile.touch && (profile.cores <= 4 || profile.memoryGb <= 3)) return 'low';
  return 'high';
}

/**
 * Low renders the world at 85 % of CSS pixels and lets dynamic resolution drop
 * to 60 %. High uses the device pixel ratio (capped at 1.5) for crisp UI.
 */
export function initialRenderScale(quality: EffectiveQuality, profile: DeviceProfile): number {
  return quality === 'high' ? Math.min(1.5, Math.max(1, profile.dpr)) : 0.85;
}

export const MIN_RENDER_SCALE = 0.6;
export const MAX_RENDER_SCALE = 1.5;

/**
 * One step of adaptive resolution. Only the Low tier moves; it reacts below
 * 40 FPS and recovers above 55 FPS to avoid oscillating every second.
 */
export function nextRenderScale(current: number, fps: number, adaptive: boolean): number {
  if (!adaptive) return current;
  if (fps > 0 && fps < 40) return Math.max(MIN_RENDER_SCALE, Math.round((current - 0.1) * 100) / 100);
  if (fps > 55 && current < 1) return Math.min(1, Math.round((current + 0.05) * 100) / 100);
  return current;
}

/** Runtime wrapper: resolves the setting once and adapts while playing. */
export class QualityService {
  private profile: DeviceProfile;
  private effective: EffectiveQuality;
  private scale: number;

  constructor(setting: Quality, profile: DeviceProfile = detectDeviceProfile()) {
    this.profile = profile;
    this.effective = effectiveQuality(setting, profile);
    this.scale = initialRenderScale(this.effective, profile);
  }

  get current(): EffectiveQuality {
    return this.effective;
  }

  get renderScale(): number {
    return this.scale;
  }

  get adaptive(): boolean {
    return this.effective === 'low';
  }

  get profileInfo(): Readonly<DeviceProfile> {
    return this.profile;
  }

  setSetting(setting: Quality): void {
    this.effective = effectiveQuality(setting, this.profile);
    this.scale = initialRenderScale(this.effective, this.profile);
  }

  /** Returns true when the scale changed and the renderer should be resized. */
  sample(fps: number): boolean {
    const next = nextRenderScale(this.scale, fps, this.adaptive);
    if (next === this.scale) return false;
    this.scale = next;
    return true;
  }
}
