import Phaser from 'phaser';
import { hideBootScreen } from '../../services/bootScreen';
import type { Services } from '../services';
import { getServices } from '../services';
import { createButton, type ButtonHandle } from '../ui/button';
import { MenuBackdrop } from '../ui/menuBackdrop';
import {
  computeMenuLayout,
  MENU_SECONDARY_HEIGHT,
  MENU_SECONDARY_WIDTH,
} from '../ui/menuLayout';
import { readSafeArea } from '../ui/safeArea';
import { uiScale } from '../ui/scale';
import { hasCoarsePointer, resolveTouchMode } from '../ui/touchMode';

const APP_VERSION = '1.0.0';

export class MenuScene extends Phaser.Scene {
  private services!: Services;

  private backdrop!: MenuBackdrop;
  private title!: Phaser.GameObjects.Text | Phaser.GameObjects.Image;
  private titleBaseScale = 1;
  private playButton!: ButtonHandle;
  private upgradesButton!: ButtonHandle;
  private leaderboardButton!: ButtonHandle;
  private settingsButton!: ButtonHandle;
  private muteButton!: ButtonHandle;
  private loginButton: ButtonHandle | null = null;
  private loggingIn = false;
  private walletText!: Phaser.GameObjects.Text;
  private footer!: Phaser.GameObjects.Text;
  private langLabel!: Phaser.GameObjects.Text;

  private bannerHeight = 0;
  private mobile = false;

  constructor() {
    super('Menu');
  }

  create(): void {
    this.services = getServices();
    // The menu always uses the first recorded station track.
    this.services.audio.setStation(1);
    const params = new URLSearchParams(window.location.search);
    this.mobile = resolveTouchMode(params.get('touch'), hasCoarsePointer());
    this.cameras.main.setBackgroundColor('#0a0512');

    this.backdrop = new MenuBackdrop(this);

    if (this.textures.exists('ui.logo')) {
      this.title = this.add.image(0, 0, 'ui.logo').setOrigin(0.5);
    } else {
      const title = this.add
        .text(0, 0, this.services.i18n.t('game.title').toUpperCase(), {
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
          fontSize: '56px',
          fontStyle: 'bold',
          color: '#ffe9f5',
          align: 'center',
        })
        .setOrigin(0.5);
      this.title = title;
    }

    this.playButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('menu.play'),
      primary: true,
      width: 340,
      height: 68,
      fontSize: 24,
      onClick: this.startGame,
    });

    this.upgradesButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('menu.upgrades'),
      width: MENU_SECONDARY_WIDTH,
      height: MENU_SECONDARY_HEIGHT,
      fontSize: 19,
      onClick: this.openUpgrades,
    });

    this.leaderboardButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('menu.leaderboard'),
      width: MENU_SECONDARY_WIDTH,
      height: MENU_SECONDARY_HEIGHT,
      fontSize: 18,
      onClick: this.openLeaderboard,
    });

    this.settingsButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('menu.settings'),
      width: MENU_SECONDARY_WIDTH,
      height: MENU_SECONDARY_HEIGHT,
      fontSize: 18,
      onClick: this.openSettings,
    });

    this.muteButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.settings.value.muted
        ? this.services.i18n.t('menu.soundEnable')
        : this.services.i18n.t('menu.soundDisable'),
      width: MENU_SECONDARY_WIDTH,
      height: MENU_SECONDARY_HEIGHT,
      fontSize: 18,
      onClick: this.toggleMute,
    });

    if (this.services.leaderboard.canLogin) {
      this.loginButton = createButton(this, {
        x: 0,
        y: 0,
        label: this.services.i18n.t('settings.login'),
        width: 150,
        height: 44,
        fontSize: 15,
        onClick: () => void this.login(),
      });
    }

    this.walletText = this.add
      .text(0, 0, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: '14px',
        color: '#ffd9a0',
      })
      .setOrigin(1, 0);

    this.footer = this.add
      .text(0, 0, this.services.i18n.t('menu.version', { version: APP_VERSION }), {
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        fontSize: '13px',
        color: '#8a7aa8',
      })
      .setOrigin(0, 1);

    this.langLabel = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        fontSize: '13px',
        color: '#8a7aa8',
      })
      .setOrigin(1, 1);

    this.layout();
    this.animateIn();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout);

    this.input.keyboard?.on('keydown-ENTER', this.startGame);
    this.input.keyboard?.on('keydown-SPACE', this.startGame);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown);
    this.game.events.once(Phaser.Core.Events.POST_RENDER, this.onFirstFrame);

    void this.prepareBanner();
  }

  private async prepareBanner(): Promise<void> {
    this.bannerHeight = this.services.platform.getBannerHeight();
    this.layout();

    try {
      const shown = await this.services.platform.showBanner();
      this.bannerHeight = shown ? this.services.platform.getBannerHeight() : 0;
    } catch {
      this.bannerHeight = 0;
    }
    if (this.scene.isActive()) this.layout();
  }

  private readonly layout = (): void => {
    const { width, height } = this.scale;
    this.backdrop.layout(width, height);

    const scale = uiScale(width, height);
    const safe = readSafeArea();
    const usableHeight = Math.max(240, height - this.bannerHeight);
    const layout = computeMenuLayout(width / scale, usableHeight / scale);

    let contentShift = 0;
    if (this.title instanceof Phaser.GameObjects.Image) {
      // Single-sprite logo. The provided art is stacked (≈2:1), so size it by
      // height and push the buttons down instead of shrinking it to a single
      // text-line slot.
      const titleY = layout.titleY * scale;
      const titleBottom = titleY + layout.titleSize * 0.78 * scale;
      const bottomReserve = (layout.compact ? 20 : 28) * scale;
      const bottomButton = layout.showcaseY * scale + (MENU_SECONDARY_HEIGHT * scale) / 2;
      const maxShift = Math.max(0, height - bottomReserve - bottomButton);
      const maxHeight = Math.min(
        2 * Math.max(24 * scale, titleY - 8 * scale),
        2 * Math.max(24 * scale, titleBottom + maxShift - 12 * scale - titleY),
      );
      const maxWidth = Math.min(width * 0.62, (layout.compact ? 380 : 620) * scale);
      const aspect = this.title.frame.width / Math.max(1, this.title.frame.height);
      const logoWidth = Math.min(maxWidth, maxHeight * aspect);
      const logoHeight = logoWidth / aspect;
      this.title.setDisplaySize(logoWidth, logoHeight);
      this.title.setPosition(width / 2, titleY);
      this.titleBaseScale = this.title.scaleX;

      contentShift = Math.min(
        maxShift,
        Math.max(0, titleY + logoHeight / 2 + (layout.compact ? 10 : 14) * scale - titleBottom),
      );
    } else {
      this.title.setFontSize(Math.round(layout.titleSize * scale));
      this.title.setPosition(width / 2, layout.titleY * scale);
      this.titleBaseScale = 1;
    }

    const buttonScale = scale * (this.mobile ? 0.8 : 1);
    for (const button of [
      this.playButton,
      this.upgradesButton,
      this.leaderboardButton,
      this.settingsButton,
      this.muteButton,
    ]) {
      button.setBaseScale(buttonScale);
    }

    if (this.loginButton) {
      // Keep the login hit area at the 44 px touch minimum on phones.
      const loginScale = this.mobile ? 1 : Math.min(1.15, scale);
      this.loginButton.setBaseScale(loginScale);
      this.loginButton.setPosition(
        safe.left + 16 * scale + (150 * loginScale) / 2,
        safe.top + 16 * scale + (44 * loginScale) / 2,
      );
      this.loginButton.setVisible(this.services.leaderboard.canLogin);
    }

    const left = width / 2 - layout.secondaryX * scale;
    const right = width / 2 + layout.secondaryX * scale;

    this.playButton.setPosition(width / 2, layout.playY * scale + contentShift);
    this.upgradesButton.setPosition(left, layout.upgradesY * scale + contentShift);
    this.leaderboardButton.setPosition(right, layout.leaderboardY * scale + contentShift);
    this.settingsButton.setPosition(left, layout.settingsY * scale + contentShift);
    this.muteButton.setPosition(right, layout.showcaseY * scale + contentShift);

    this.walletText.setFontSize(Math.round((layout.compact ? 17 : 20) * scale));
    this.walletText.setPosition(
      width - safe.right - 16 * scale,
      safe.top + (layout.compact ? 10 : 14) * scale,
    );
    this.walletText.setText(
      this.services.i18n.t('menu.wallet', {
        cash: this.services.save.value.cash,
        best: this.services.save.value.best.cash,
      }),
    );

    const account = this.services.save.isAuthorized
      ? this.services.save.playerName
      : this.services.i18n.t('menu.guest');
    this.footer.setFontSize(Math.round(13 * scale));
    this.langLabel.setFontSize(Math.round(13 * scale));
    const footerY = layout.footerY * scale - safe.bottom;
    this.footer.setPosition(safe.left + 16 * scale, footerY);
    this.langLabel.setPosition(width - safe.right - 16 * scale, footerY);
    this.langLabel.setText(`${this.services.i18n.label} · ${account}`);
    this.footer.setVisible(!layout.compact);
    this.langLabel.setVisible(!layout.compact);
  };

  private readonly onFirstFrame = (): void => {
    hideBootScreen();
    this.services.lifecycle.ready();
  };

  private readonly onShutdown = (): void => {
    this.scale.off(Phaser.Scale.Events.RESIZE, this.layout);
    this.input.keyboard?.off('keydown-ENTER', this.startGame);
    this.input.keyboard?.off('keydown-SPACE', this.startGame);
  };

  private async login(): Promise<void> {
    if (this.loggingIn) return;
    this.loggingIn = true;
    this.services.audio.uiClick();
    this.loginButton?.setLabel(this.services.i18n.t('settings.loginWait'));

    const ok = await this.services.leaderboard.login();
    this.loggingIn = false;
    this.loginButton?.setLabel(this.services.i18n.t('settings.login'));

    if (ok) {
      this.services.audio.uiConfirm();
      this.layout();
    } else {
      this.services.audio.denied();
    }
  }

  private readonly startGame = (): void => {
    this.services.audio.uiConfirm();
    this.scene.start('Game');
  };

  private readonly openUpgrades = (): void => {
    this.services.audio.uiClick();
    this.scene.start('Upgrades');
  };

  private readonly openLeaderboard = (): void => {
    this.services.audio.uiClick();
    this.scene.start('Leaderboard');
  };

  private readonly openSettings = (): void => {
    this.services.audio.uiClick();
    this.scene.start('Settings', { from: 'Menu' });
  };

  private readonly toggleMute = (): void => {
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

    this.muteButton.setLabel(
      this.services.i18n.t(muted ? 'menu.soundEnable' : 'menu.soundDisable'),
    );
  };

  override update(time: number, delta: number): void {
    this.backdrop.update(time, delta);
    this.title.setScale(this.titleBaseScale * (1 + Math.sin(time * 0.0011) * 0.006));
  }

  private animateIn(): void {
    this.title.setAlpha(0);
    this.tweens.add({
      targets: this.title,
      alpha: 1,
      duration: 620,
      ease: 'Sine.easeOut',
    });

    const buttons = [
      this.playButton,
      this.upgradesButton,
      this.leaderboardButton,
      this.settingsButton,
      this.muteButton,
      ...(this.loginButton ? [this.loginButton] : []),
    ];
    buttons.forEach((button, index) => {
      button.container.setAlpha(0);
      this.tweens.add({
        targets: button.container,
        alpha: 1,
        delay: 90 + index * 55,
        duration: 320,
        ease: 'Sine.easeOut',
      });
    });
  }
}
