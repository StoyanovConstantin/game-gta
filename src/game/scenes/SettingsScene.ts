import Phaser from 'phaser';
import type { Lang } from '../../services/i18n';
import { LANGUAGES } from '../../services/i18n';
import { LAYER } from '../../render/depth';
import type { PauseData } from './PauseScene';
import { getServices } from '../services';
import { createButton, type ButtonHandle } from '../ui/button';
import { uiScale } from '../ui/scale';

const SANS = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export interface SettingsSceneData {
  from?: 'Menu' | 'Pause';
  pause?: PauseData;
}

interface LangButton {
  lang: Lang;
  button: ButtonHandle;
}

/** Sound, language, account and progress — reachable from the menu and pause. */
export class SettingsScene extends Phaser.Scene {
  private services = getServices();
  private from: 'Menu' | 'Pause' = 'Menu';
  private pauseData: PauseData = {};

  private backdrop!: Phaser.GameObjects.Graphics;
  private title!: Phaser.GameObjects.Text;

  private musicLabel!: Phaser.GameObjects.Text;
  private musicValue!: Phaser.GameObjects.Text;
  private musicMinus!: ButtonHandle;
  private musicPlus!: ButtonHandle;

  private sfxLabel!: Phaser.GameObjects.Text;
  private sfxValue!: Phaser.GameObjects.Text;
  private sfxMinus!: ButtonHandle;
  private sfxPlus!: ButtonHandle;

  private soundLabel!: Phaser.GameObjects.Text;
  private soundButton!: ButtonHandle;

  private langLabel!: Phaser.GameObjects.Text;
  private langButtons: LangButton[] = [];

  private accountLabel!: Phaser.GameObjects.Text;
  private accountButton!: ButtonHandle;

  private resetLabel!: Phaser.GameObjects.Text;
  private resetButton!: ButtonHandle;

  private qualityLabel!: Phaser.GameObjects.Text;
  private qualityButton!: ButtonHandle;


  private tutorialLabel!: Phaser.GameObjects.Text;
  private tutorialButton!: ButtonHandle;

  private statusText!: Phaser.GameObjects.Text;
  private backButton!: ButtonHandle;

  private bannerHeight = 0;
  private resetArmed = false;
  private busy = false;

  constructor() {
    super('Settings');
  }

  init(data: SettingsSceneData | undefined): void {
    this.from = data?.from ?? 'Menu';
    this.pauseData = data?.pause ?? {};
  }

  create(): void {
    this.services = getServices();
    this.busy = false;
    this.resetArmed = false;
    this.cameras.main.setBackgroundColor('#0a0512');
    this.bannerHeight = this.services.platform.getBannerHeight();
    void this.services.platform.hideBanner();

    this.backdrop = this.add.graphics().setDepth(LAYER.ground);

    this.title = this.add
      .text(0, 0, this.services.i18n.t('settings.title'), {
        fontFamily: SANS,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ff2a85',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui);

    this.musicLabel = this.label('settings.music');
    this.musicValue = this.value();
    this.musicMinus = this.smallButton('−', () => this.stepVolume('music', -0.1));
    this.musicPlus = this.smallButton('+', () => this.stepVolume('music', 0.1));

    this.sfxLabel = this.label('settings.sfx');
    this.sfxValue = this.value();
    this.sfxMinus = this.smallButton('−', () => this.stepVolume('sfx', -0.1));
    this.sfxPlus = this.smallButton('+', () => this.stepVolume('sfx', 0.1));

    this.soundLabel = this.label('settings.sound');
    this.soundButton = this.actionButton(120, () => this.toggleMute());

    this.langLabel = this.label('settings.language');
    for (const lang of LANGUAGES) {
      this.langButtons.push({
        lang,
        button: this.actionButton(84, () => this.setLanguage(lang), 12),
      });
    }

    this.accountLabel = this.label('settings.account');
    this.accountButton = this.actionButton(140, () => void this.login(), 14);

    this.resetLabel = this.label('settings.progress');
    this.resetButton = this.actionButton(180, () => void this.resetProgress(), 14);

    this.qualityLabel = this.label('settings.quality');
    this.qualityButton = this.actionButton(130, () => this.cycleQuality(), 14);


    this.tutorialLabel = this.label('settings.tutorial');
    this.tutorialButton = this.actionButton(180, () => void this.replayTutorial(), 14);

    this.statusText = this.add
      .text(0, 0, '', {
        fontFamily: SANS,
        fontSize: '13px',
        color: '#9df7ff',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui)
      .setVisible(false);

    this.backButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('common.back'),
      width: 160,
      height: 44,
      fontSize: 16,
      onClick: this.goBack,
    });
    this.backButton.container.setDepth(LAYER.ui);

    this.input.keyboard?.on('keydown-ESC', this.goBack);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown);

    this.refresh();
    this.layout();

    if (this.services.leaderboard.canLogin) {
      this.showStatus(this.services.i18n.t('settings.loginHint'), '#8a7aa8');
    }
  }

  private label(key: string): Phaser.GameObjects.Text {
    return this.add
      .text(0, 0, this.services.i18n.t(key), {
        fontFamily: SANS,
        fontSize: '16px',
        color: '#ffdcf0',
      })
      .setOrigin(1, 0.5)
      .setDepth(LAYER.ui);
  }

  private value(): Phaser.GameObjects.Text {
    return this.add
      .text(0, 0, '', {
        fontFamily: MONO,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#39ff88',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui);
  }

  private smallButton(label: string, onClick: () => void): ButtonHandle {
    const button = createButton(this, {
      x: 0,
      y: 0,
      label,
      width: 40,
      height: 36,
      fontSize: 18,
      onClick,
    });
    button.container.setDepth(LAYER.ui);
    return button;
  }

  private actionButton(width: number, onClick: () => void, fontSize = 15): ButtonHandle {
    const button = createButton(this, {
      x: 0,
      y: 0,
      label: '',
      width,
      height: 36,
      fontSize,
      onClick,
    });
    button.container.setDepth(LAYER.ui);
    return button;
  }

  private refresh(): void {
    const settings = this.services.settings.value;
    this.musicValue.setText(`${Math.round(settings.music * 100)}%`);
    this.sfxValue.setText(`${Math.round(settings.sfx * 100)}%`);
    this.soundButton.setLabel(
      this.services.i18n.t(settings.muted ? 'menu.soundOff' : 'menu.soundOn'),
    );

    for (const { lang, button } of this.langButtons) {
      const name = lang === 'ru' ? 'Русский' : lang === 'en' ? 'English' : 'Türkçe';
      button.setLabel(lang === this.services.i18n.current ? `● ${name}` : name);
    }

    const authorized = this.services.save.isAuthorized;
    this.accountLabel.setText(
      authorized
        ? this.services.i18n.t('settings.signedIn', { name: this.services.save.playerName })
        : this.services.i18n.t('settings.guest'),
    );
    this.accountButton.setVisible(
      !authorized && this.services.platform.kind === 'yandex',
    );
    this.accountButton.setLabel(this.services.i18n.t('settings.login'));
    this.resetButton.setLabel(
      this.services.i18n.t(this.resetArmed ? 'settings.resetConfirm' : 'settings.reset'),
    );
    this.qualityButton.setLabel(this.services.i18n.t(`quality.${settings.quality}`));
    this.tutorialButton.setLabel(this.services.i18n.t('settings.tutorialReplay'));
  }

  private cycleQuality(): void {
    const current = this.services.settings.value.quality;
    const next: typeof current = current === 'auto' ? 'low' : current === 'low' ? 'high' : 'auto';
    this.services.settings.update({ quality: next });
    this.services.quality.setSetting(next);
    this.services.audio.uiConfirm();
    this.refresh();
    this.showStatus(
      this.services.i18n.t(`quality.${next}`),
      '#9df7ff',
    );
  }

  private async replayTutorial(): Promise<void> {
    this.services.save.update({ tutorialDone: false });
    await this.services.save.flush();
    this.services.audio.uiConfirm();
    this.showStatus(this.services.i18n.t('settings.tutorialReset'), '#ffd9a0');
  }

  private stepVolume(field: 'music' | 'sfx', delta: number): void {
    const current = this.services.settings.value[field];
    const next = Math.min(1, Math.max(0, Math.round((current + delta) * 10) / 10));
    this.services.settings.update({ [field]: next });
    this.services.audio.setVolumes(
      this.services.settings.value.music,
      this.services.settings.value.sfx,
    );
    this.services.audio.uiClick();
    this.refresh();
  }

  private toggleMute(): void {
    const muted = !this.services.settings.value.muted;
    this.services.settings.update({ muted });
    if (muted) {
      // Let the click attack through before the master bus fades.
      this.services.audio.uiClick();
      this.services.lifecycle.muteFor('user');
    } else {
      this.services.lifecycle.unmuteFor('user');
      this.services.audio.uiClick();
    }
    this.refresh();
  }

  private setLanguage(lang: Lang): void {
    this.services.audio.uiClick();
    if (lang === this.services.i18n.current) return;
    this.services.i18n.setLang(lang);
    this.services.settings.update({ lang });
    this.scene.restart({ from: this.from, pause: this.pauseData } satisfies SettingsSceneData);
  }

  private async login(): Promise<void> {
    if (this.busy) return;
    this.services.audio.uiClick();
    this.busy = true;
    this.accountButton.setEnabled(false);
    this.showStatus(this.services.i18n.t('settings.loginWait'), '#9df7ff');

    const ok = await this.services.leaderboard.login();
    this.busy = false;
    this.accountButton.setEnabled(true);

    if (ok) {
      this.showStatus(
        this.services.i18n.t('settings.loginSuccess', { name: this.services.save.playerName }),
        '#39ff88',
      );
      this.refresh();
      this.layout();
    } else {
      this.showStatus(this.services.i18n.t('settings.loginFailed'), '#ff3b30');
    }
  }

  private async resetProgress(): Promise<void> {
    if (this.busy) return;
    this.services.audio.uiClick();

    if (!this.resetArmed) {
      this.resetArmed = true;
      this.refresh();
      return;
    }

    this.busy = true;
    this.resetButton.setEnabled(false);
    await this.services.save.reset();
    this.resetArmed = false;
    this.busy = false;
    this.resetButton.setEnabled(true);
    this.refresh();
    this.showStatus(this.services.i18n.t('settings.resetDone'), '#ffd9a0');
  }

  private showStatus(text: string, color: string): void {
    this.statusText.setText(text).setColor(color).setVisible(true);
  }

  private readonly layout = (): void => {
    const { width, height } = this.scale;
    const scale = uiScale(width, height);
    const compact = height / scale < 560;
    const usable = Math.max(300, height - this.bannerHeight);

    this.drawBackdrop(width, height);

    this.title.setFontSize(Math.round((compact ? 22 : 30) * scale));
    this.title.setPosition(width / 2, (compact ? 24 : 34) * scale);

    const leftX = width * (compact ? 0.27 : 0.29);
    const rightX = width * (compact ? 0.72 : 0.71);
    const startY = (compact ? 88 : 126) * scale;
    const gap = (compact ? 40 : 52) * scale;

    const placeRow = (
      columnX: number,
      index: number,
      label: Phaser.GameObjects.Text,
    ): number => {
      const y = startY + gap * index;
      label.setFontSize(Math.round((compact ? 13 : 16) * scale));
      label.setPosition(columnX - 96 * scale, y);
      return y;
    };

    const valueSize = Math.round((compact ? 13 : 15) * scale);
    const smallScale = 0.9 * scale;
    const buttonGap = 4 * scale;

    const musicY = placeRow(leftX, 0, this.musicLabel);
    this.musicValue.setFontSize(valueSize);
    this.musicValue.setPosition(leftX, musicY);
    this.musicMinus.setBaseScale(scale);
    this.musicPlus.setBaseScale(scale);
    this.musicMinus.setPosition(leftX - 46 * scale, musicY);
    this.musicPlus.setPosition(leftX + 46 * scale, musicY);

    const sfxY = placeRow(leftX, 1, this.sfxLabel);
    this.sfxValue.setFontSize(valueSize);
    this.sfxValue.setPosition(leftX, sfxY);
    this.sfxMinus.setBaseScale(scale);
    this.sfxPlus.setBaseScale(scale);
    this.sfxMinus.setPosition(leftX - 46 * scale, sfxY);
    this.sfxPlus.setPosition(leftX + 46 * scale, sfxY);

    const soundY = placeRow(leftX, 2, this.soundLabel);
    this.soundButton.setBaseScale(smallScale);
    this.soundButton.setPosition(leftX + 20 * scale, soundY);

    const qualityY = placeRow(leftX, 3, this.qualityLabel);
    this.qualityButton.setBaseScale(smallScale);
    this.qualityButton.setPosition(leftX + 20 * scale, qualityY);

    const langY = placeRow(rightX, 0, this.langLabel);
    const totalWidth =
      this.langButtons.length * 84 * scale + (this.langButtons.length - 1) * buttonGap;
    this.langButtons.forEach(({ button }, index) => {
      button.setBaseScale(scale);
      button.setPosition(
        rightX + 64 * scale - totalWidth / 2 + 42 * scale + index * (84 + 4) * scale,
        langY,
      );
    });

    const accountY = placeRow(rightX, 1, this.accountLabel);
    this.accountButton.setBaseScale(smallScale);
    this.accountButton.setPosition(rightX + 24 * scale, accountY);

    const resetY = placeRow(rightX, 2, this.resetLabel);
    this.resetButton.setBaseScale(smallScale);
    this.resetButton.setPosition(rightX + 24 * scale, resetY);

    const tutorialY = placeRow(rightX, 3, this.tutorialLabel);
    this.tutorialButton.setBaseScale(smallScale);
    this.tutorialButton.setPosition(rightX + 24 * scale, tutorialY);

    this.statusText.setFontSize(Math.round(12 * scale));
    this.statusText.setPosition(width / 2, compact ? usable - 16 * scale : usable - 62 * scale);

    this.backButton.setBaseScale(scale);
    if (compact) {
      this.backButton.setPosition(82 * scale, 28 * scale);
    } else {
      this.backButton.setPosition(width / 2, usable - 28 * scale);
    }
  };

  private drawBackdrop(width: number, height: number): void {
    const g = this.backdrop;
    g.clear();
    g.fillStyle(0x0a0512, 1);
    g.fillRect(0, 0, width, height);
    g.fillGradientStyle(0x1a0b2e, 0x1a0b2e, 0x241033, 0x12081f, 1);
    g.fillRect(0, 0, width, height);
    g.lineStyle(1, 0xff2a85, 0.12);
    for (let x = 0; x < width; x += 64) g.lineBetween(x, 0, x, height);
    for (let y = 0; y < height; y += 64) g.lineBetween(0, y, width, y);
  }

  private readonly goBack = (): void => {
    this.services.audio.uiClick();
    if (this.from === 'Pause') {
      this.scene.start('Pause', this.pauseData);
    } else {
      this.scene.start('Menu');
    }
  };

  private readonly onShutdown = (): void => {
    this.scale.off(Phaser.Scale.Events.RESIZE, this.layout);
    this.input.keyboard?.off('keydown-ESC', this.goBack);
    this.langButtons.length = 0;
  };
}
