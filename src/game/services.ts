import type { IPlatform } from '../platform/types';
import type { AdsService } from '../services/ads';
import type { AudioService } from '../services/audio';
import type { I18n } from '../services/i18n';
import type { LeaderboardService } from '../services/leaderboard';
import type { Lifecycle } from '../services/lifecycle';
import type { QualityService } from '../services/quality';
import type { SaveService } from '../services/save';
import type { SettingsService } from '../services/settings';

export interface Services {
  platform: IPlatform;
  i18n: I18n;
  settings: SettingsService;
  audio: AudioService;
  lifecycle: Lifecycle;
  save: SaveService;
  ads: AdsService;
  leaderboard: LeaderboardService;
  quality: QualityService;
}

let active: Services | null = null;

export function setServices(services: Services): void {
  active = services;
}

export function getServices(): Services {
  if (!active) throw new Error('[sunset] services are not initialized');
  return active;
}
