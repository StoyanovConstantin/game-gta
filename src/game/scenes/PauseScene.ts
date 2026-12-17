import Phaser from 'phaser';
import { LAYER } from '../../render/depth';
import { clearRunSession } from '../runSession';
import type { GameScene } from './GameScene';
import { getServices } from '../services';
import { createButton, type ButtonHandle } from '../ui/button';
import { uiScale } from '../ui/scale';

const SANS = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export interface PauseData {
  cash?: number;
  timer?: number;
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

/** Logical pause over a frozen Game scene. */
export class PauseScene extends Phaser.Scene {
  private services = getServices();
  private pauseData: PauseData = {};

  private backdrop!: Phaser.GameObjects.Graphics;
  private title!: Phaser.GameObjects.Text;
  private stats!: Phaser.GameObjects.Text;
  private walletText!: Phaser.GameObjects.Text;
  private resumeButton!: ButtonHandle;
  private settingsButton!: ButtonHandle;
  private restartButton!: ButtonHandle;
  private menuButton!: ButtonHandle;

  constructor() {
    super('Pause');
  }

  init(data: PauseData | undefined): void {
    this.pauseData = data ?? {};
  }

  create(): void {
    this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');
    this.scene.bringToTop();
    this.input.enabled = true;
    void this.services.platform.hideBanner();
    this.services.lifecycle.stopGameplay();

    this.backdrop = this.add.graphics().setDepth(LAYER.ui - 20);

    this.title = this.add
      .text(0, 0, this.services.i18n.t('pause.title'), {
        fontFamily: SANS,
        fontSize: '48px',
        fontStyle: 'bold',
        color: '#ff2a85',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui);

    const stats = [
      this.services.i18n.t('pause.time', { time: formatTime(this.pauseData.timer ?? 0) }),
      this.services.i18n.t('pause.cash', { cash: this.pauseData.cash ?? 0 }),
    ];
    this.stats = this.add
      .text(0, 0, stats.join('   ·   '), {
        fontFamily: MONO,
        fontSize: '17px',
        color: '#ffd9a0',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui);

    this.walletText = this.add
      .text(0, 0, '', {
        fontFamily: MONO,
        fontSize: '20px',
        color: '#9df7ff',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui);

    this.resumeButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('pause.resume'),
      primary: true,
      width: 320,
      height: 62,
      fontSize: 22,
      onClick: this.resume,
    });
    this.settingsButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('pause.settings'),
      width: 260,
      height: 50,
      fontSize: 17,
      onClick: this.openSettings,
    });
    this.restartButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('pause.restart'),
      width: 260,
      height: 50,
      fontSize: 17,
      onClick: this.restart,
    });
    this.menuButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('pause.menu'),
      width: 260,
      height: 50,
      fontSize: 17,
      onClick: this.openMenu,
    });

    for (const button of [
      this.resumeButton,
      this.settingsButton,
      this.restartButton,
      this.menuButton,
    ]) {
      button.container.setDepth(LAYER.ui);
    }

    this.input.keyboard?.on('keydown-ESC', this.resume);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown);
    this.layout();
  }

  private readonly layout = (): void => {
    const { width, height } = this.scale;
    const scale = uiScale(width, height);
    const compact = height / scale < 560;

    // The panel scales with the UI, otherwise 48px text at 1.46× UI scale
    // would spill out of a fixed 520×520 box.
    const panelWidth = Math.min(width - 32, 520 * scale);
    const panelHeight = Math.min(height - 24, 520 * scale);
    const panelX = width / 2 - panelWidth / 2;
    const panelY = height / 2 - panelHeight / 2;

    this.drawBackdrop(width, height, panelX, panelY, panelWidth, panelHeight);

    this.title.setFontSize(Math.round((compact ? 34 : 48) * scale));
    this.title.setPosition(width / 2, panelY + panelHeight * (compact ? 0.13 : 0.15));

    this.stats.setFontSize(Math.round((compact ? 13 : 17) * scale));
    this.stats.setPosition(width / 2, panelY + panelHeight * (compact ? 0.25 : 0.27));

    this.walletText
      .setFontSize(Math.round((compact ? 15 : 20) * scale))
      .setPosition(width / 2, panelY + panelHeight * (compact ? 0.33 : 0.35))
      .setText(
        this.services.i18n.t('menu.wallet', {
          cash: this.services.save.value.cash,
          best: this.services.save.value.best.cash,
        }),
      );

    const gap = (compact ? 54 : 64) * scale;
    const startY = panelY + panelHeight * (compact ? 0.47 : 0.49);

    this.resumeButton.setBaseScale(scale);
    this.settingsButton.setBaseScale(scale);
    this.restartButton.setBaseScale(scale);
    this.menuButton.setBaseScale(scale);

    this.resumeButton.setPosition(width / 2, startY);
    this.settingsButton.setPosition(width / 2, startY + gap);
    this.restartButton.setPosition(width / 2, startY + gap * 2);
    this.menuButton.setPosition(width / 2, startY + gap * 3);
  };

  private drawBackdrop(
    width: number,
    height: number,
    x: number,
    y: number,
    panelWidth: number,
    panelHeight: number,
  ): void {
    const g = this.backdrop;
    g.clear();
    g.fillStyle(0x05030a, 0.72);
    g.fillRect(0, 0, width, height);

    g.fillStyle(0x0b1020, 0.94);
    g.fillRect(x, y, panelWidth, panelHeight);

    g.lineStyle(2, 0x22eecc, 0.5);
    g.strokeRect(x + 1, y + 1, panelWidth - 2, panelHeight - 2);

    // Square corner brackets echo the menu buttons.
    const bracket = 22;
    g.lineStyle(3, 0x22eecc, 0.9);
    for (const corner of [
      { x, y, sx: 1, sy: 1 },
      { x: x + panelWidth, y, sx: -1, sy: 1 },
      { x, y: y + panelHeight, sx: 1, sy: -1 },
      { x: x + panelWidth, y: y + panelHeight, sx: -1, sy: -1 },
    ]) {
      g.lineBetween(corner.x, corner.y, corner.x + bracket * corner.sx, corner.y);
      g.lineBetween(corner.x, corner.y, corner.x, corner.y + bracket * corner.sy);
    }
  }

  private readonly resume = (): void => {
    this.services.audio.uiConfirm();
    const game = this.scene.get('Game') as GameScene;
    this.scene.stop();
    game.resumeFromPause();
  };

  private readonly openSettings = (): void => {
    this.services.audio.uiClick();
    this.scene.start('Settings', { from: 'Pause', pause: this.pauseData });
  };

  private readonly restart = (): void => {
    this.services.audio.uiClick();
    clearRunSession();
    this.scene.stop('Game');
    this.scene.start('Game');
  };

  private readonly openMenu = (): void => {
    this.services.audio.uiClick();
    clearRunSession();
    this.scene.stop('Game');
    this.scene.start('Menu');
  };

  private readonly onShutdown = (): void => {
    this.scale.off(Phaser.Scale.Events.RESIZE, this.layout);
    this.input.keyboard?.off('keydown-ESC', this.resume);
  };
}

