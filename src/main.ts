import Phaser from 'phaser';
import { createGameConfig } from './game/config';
import { setServices } from './game/services';
import { createPlatform } from './platform';
import { AdsService } from './services/ads';
import { AudioService } from './services/audio';
import { showBootError } from './services/bootScreen';
import { I18n } from './services/i18n';
import { LeaderboardService } from './services/leaderboard';
import { Lifecycle } from './services/lifecycle';
import { QualityService } from './services/quality';
import { SaveService } from './services/save';
import { SettingsService } from './services/settings';
import { initRotateHint } from './game/ui/rotateHint';

async function boot(): Promise<void> {
  const platform = await createPlatform();

  const i18n = new I18n();
  i18n.init(platform.getLang());

  const settings = new SettingsService(platform.getStorage());
  settings.load();
  if (settings.value.lang) i18n.setLang(settings.value.lang);
  initRotateHint(i18n);

  const audio = new AudioService();
  audio.setVolumes(settings.value.music, settings.value.sfx);

  const save = new SaveService(platform);
  try {
    await save.load();
  } catch (error) {
    console.warn('[sunset] save load failed, using defaults', error);
  }
  audio.setStation(save.value.radio);

  const lifecycle = new Lifecycle(platform);
  lifecycle.events.on('mute', (muted) => audio.setMuted(muted));
  lifecycle.bind();
  if (settings.value.muted) lifecycle.muteFor('user');

  const ads = new AdsService(platform, lifecycle);
  const leaderboard = new LeaderboardService(platform, save);
  const qualityParam = new URLSearchParams(window.location.search).get('quality');
  const qualitySetting =
    qualityParam === 'low' || qualityParam === 'high' || qualityParam === 'auto'
      ? qualityParam
      : settings.value.quality;
  const quality = new QualityService(qualitySetting);

  setServices({ platform, i18n, settings, audio, lifecycle, save, ads, leaderboard, quality });

  // Banner state must be known before the first layout so the safe area fits.
  try {
    await platform.refreshBanner();
  } catch {
    // no banner is a valid state
  }

  // The HUD uses a seven-segment font; wait for it so Phaser does not bake
  // fallback glyphs into the canvas textures.
  try {
    if ('fonts' in document) await document.fonts.load('16px "DSEG7"');
  } catch (error) {
    console.warn('[sunset] digital HUD font failed to load', error);
  }

  const game = new Phaser.Game(createGameConfig());
  window.__game = game;

  // Browsers only allow audio after a gesture; unlock once, silently.
  const unlockAudio = (): void => audio.unlock();
  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });

  // Yandex moderation: no native context menu anywhere in the game.
  document.addEventListener('contextmenu', (event) => event.preventDefault());

  window.addEventListener('beforeunload', () => {
    void save.flush();
    save.dispose();
    lifecycle.dispose();
    audio.dispose();
    platform.dispose();
  });
}

boot().catch((error: unknown) => {
  console.error('[sunset] boot failed', error);
  showBootError(error);
});
