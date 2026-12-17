import type { KVStorage } from '../platform/types';
import type { Lang } from './i18n';

export type Quality = 'auto' | 'low' | 'high';

export interface SettingsData {
  music: number;
  sfx: number;
  /** Player intent, independent of temporary platform/ad mutes. */
  muted: boolean;
  lang?: Lang;
  quality: Quality;
}

export const SETTINGS_KEY = 'sc.settings.v1';

export const DEFAULT_SETTINGS: SettingsData = {
  music: 0.7,
  sfx: 0.8,
  muted: false,
  quality: 'auto',
};

function sanitize(raw: unknown): SettingsData {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  const source = raw as Record<string, unknown>;
  const music = typeof source['music'] === 'number' ? Math.min(1, Math.max(0, source['music'])) : DEFAULT_SETTINGS.music;
  const sfx = typeof source['sfx'] === 'number' ? Math.min(1, Math.max(0, source['sfx'])) : DEFAULT_SETTINGS.sfx;
  const quality = source['quality'];
  const lang = source['lang'];
  return {
    music,
    sfx,
    muted: source['muted'] === true,
    quality: quality === 'low' || quality === 'high' ? quality : 'auto',
    ...(lang === 'ru' || lang === 'en' || lang === 'tr' ? { lang } : {}),
  };
}

export class SettingsService {
  private data: SettingsData = { ...DEFAULT_SETTINGS };

  constructor(private readonly storage: KVStorage) {}

  get value(): Readonly<SettingsData> {
    return this.data;
  }

  load(): void {
    try {
      const raw = this.storage.getItem(SETTINGS_KEY);
      if (raw) this.data = sanitize(JSON.parse(raw));
    } catch {
      this.data = { ...DEFAULT_SETTINGS };
    }
  }

  update(patch: Partial<SettingsData>): void {
    this.data = { ...this.data, ...patch };
    this.persist();
  }

  reset(): void {
    this.data = { ...DEFAULT_SETTINGS };
    this.persist();
  }

  private persist(): void {
    try {
      this.storage.setItem(SETTINGS_KEY, JSON.stringify(this.data));
    } catch {
      // storage disabled: settings simply do not persist
    }
  }
}
