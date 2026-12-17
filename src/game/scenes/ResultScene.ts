import Phaser from 'phaser';
import { LAYER } from '../../render/depth';
import type { RunResult } from '../../sim/types';
import { clearRunSession, getRunSession, reviveRun } from '../runSession';
import { getServices } from '../services';
import { createButton, type ButtonHandle } from '../ui/button';
import { readSafeArea } from '../ui/safeArea';
import { uiScale } from '../ui/scale';
import { hasCoarsePointer, resolveTouchMode } from '../ui/touchMode';

const SANS = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

const FALLBACK: RunResult = {
  reason: 'timeup',
  cash: 0,
  deliveries: 0,
  bestCombo: 0,
  distance: 0,
  duration: 0,
  style: 0,
  stars: 0,
  record: false,
  wallet: 0,
};

/** End-of-run summary: stats, rewarded second chance and restart. */
export class ResultScene extends Phaser.Scene {
  private result: RunResult = FALLBACK;
  private services = getServices();

  private title!: Phaser.GameObjects.Text;
  private record!: Phaser.GameObjects.Text;
  private wallet!: Phaser.GameObjects.Text;
  private status!: Phaser.GameObjects.Text;
  private statLabels: Phaser.GameObjects.Text[] = [];
  private statValues: Phaser.GameObjects.Text[] = [];
  private tableGfx!: Phaser.GameObjects.Graphics;
  private againButton!: ButtonHandle;
  private secondChanceButton!: ButtonHandle;
  private upgradesButton!: ButtonHandle;
  private menuButton!: ButtonHandle;
  private backdrop!: Phaser.GameObjects.Graphics;

  private bannerHeight = 0;
  private mobile = false;
  private busy = false;

  constructor() {
    super('Result');
  }

  init(data: Partial<RunResult> | undefined): void {
    this.result = { ...FALLBACK, ...data };
  }

  create(): void {
    this.services = getServices();
    const params = new URLSearchParams(window.location.search);
    this.mobile = resolveTouchMode(params.get('touch'), hasCoarsePointer());
    this.busy = false;
    this.cameras.main.setBackgroundColor('#0a0512');
    this.backdrop = this.add.graphics().setDepth(LAYER.ground);
    this.tableGfx = this.add.graphics().setDepth(LAYER.ui - 1);
    this.statLabels = [];
    this.statValues = [];

    const titleKey = `result.title.${this.result.reason}`;
    const color =
      this.result.reason === 'timeup'
        ? '#ffd9a0'
        : this.result.reason === 'busted'
          ? '#00f0ff'
          : '#ff3b30';

    this.title = this.add
      .text(0, 0, this.services.i18n.t(titleKey), {
        fontFamily: SANS,
        fontSize: '54px',
        fontStyle: 'bold',
        color,
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui);

    this.record = this.add
      .text(0, 0, this.services.i18n.t('result.record'), {
        fontFamily: MONO,
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#39ff88',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui)
      .setVisible(this.result.record);

    const stats: Array<[string, string]> = [
      [this.services.i18n.t('result.cash'), `$${this.result.cash}`],
      [this.services.i18n.t('result.deliveries'), String(this.result.deliveries)],
      [this.services.i18n.t('result.combo'), `${this.result.bestCombo}`],
      [this.services.i18n.t('result.style'), String(this.result.style)],
      [this.services.i18n.t('result.distance'), `${Math.round(this.result.distance)} m`],
      [this.services.i18n.t('result.duration'), formatTime(this.result.duration)],
      [this.services.i18n.t('result.stars'), '★'.repeat(this.result.stars) || '—'],
    ];

    for (const [label] of stats) {
      this.statLabels.push(
        this.add
          .text(0, 0, label, {
            fontFamily: SANS,
            fontSize: '14px',
            color: '#8a7aa8',
          })
          .setOrigin(0, 0.5)
          .setDepth(LAYER.ui),
      );
    }
    for (const [, value] of stats) {
      this.statValues.push(
        this.add
          .text(0, 0, value, {
            fontFamily: MONO,
            fontSize: '19px',
            fontStyle: 'bold',
            color: '#ffdcf0',
          })
          .setOrigin(1, 0.5)
          .setDepth(LAYER.ui),
      );
    }

    this.wallet = this.add
      .text(0, 0, this.services.i18n.t('result.wallet', { cash: this.result.wallet }), {
        fontFamily: SANS,
        fontSize: '15px',
        color: '#9df7ff',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui);

    this.status = this.add
      .text(0, 0, '', {
        fontFamily: SANS,
        fontSize: '13px',
        color: '#ff3b30',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui)
      .setVisible(false);

    this.againButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('result.again'),
      primary: true,
      width: 210,
      height: 58,
      fontSize: 21,
      onClick: () => void this.playAgain(),
    });
    this.secondChanceButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('result.secondChance'),
      width: 340,
      height: 56,
      fontSize: 19,
      onClick: () => void this.secondChance(),
    });
    this.upgradesButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('result.upgrades'),
      width: 170,
      height: 50,
      fontSize: 17,
      onClick: this.openUpgrades,
    });
    this.menuButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('result.menu'),
      width: 150,
      height: 50,
      fontSize: 17,
      onClick: this.openMenu,
    });
    for (const button of [
      this.againButton,
      this.secondChanceButton,
      this.upgradesButton,
      this.menuButton,
    ]) {
      button.container.setDepth(LAYER.ui);
    }

    const session = getRunSession();
    const canSecondChance = Boolean(session) && !session!.usedSecondChance;
    this.secondChanceButton.setVisible(canSecondChance);

    this.input.keyboard?.on('keydown-ENTER', this.onEnter);
    this.input.keyboard?.on('keydown-ESC', this.openMenu);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown);
    this.layout();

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
    const scale = uiScale(width, height);
    const compact = height / scale < 560;
    const usable = Math.max(300, height - this.bannerHeight - readSafeArea().bottom);

    this.drawBackdrop(width, height);

    this.title.setFontSize(Math.round((compact ? 38 : 54) * scale));
    this.title.setPosition(width / 2, usable * (compact ? 0.12 : 0.14));

    this.record.setPosition(width / 2, usable * (compact ? 0.12 : 0.14) + 34 * scale);
    this.record.setFontSize(Math.round(16 * scale));

    const mobile = this.mobile;
    const startY = usable * (mobile ? (compact ? 0.34 : 0.32) : (compact ? 0.28 : 0.3));
    const rowHeight = (compact ? (mobile ? 20 : 24) : 32) * scale;
    const tableWidth = Math.min(width - 32 * scale, (compact ? 460 : 560) * scale);
    const tableLeft = width / 2 - tableWidth / 2;
    const tableRight = width / 2 + tableWidth / 2;
    // On phones the seven stats become a 2×4 grid: the table is half as tall,
    // which leaves room for the rewarded-ad button above the bottom row.
    const twoColumns = mobile;
    const columns = twoColumns ? 2 : 1;
    const rows = Math.ceil(this.statLabels.length / columns);
    const tableHeight = rows * rowHeight + 12 * scale;
    const rowsTop = startY + 6 * scale;

    this.tableGfx.clear();
    this.tableGfx.fillStyle(0x12081f, 0.82);
    this.tableGfx.fillRoundedRect(
      tableLeft,
      startY - 6 * scale,
      tableWidth,
      tableHeight,
      14 * scale,
    );
    this.tableGfx.lineStyle(1, 0xff2a85, 0.32);
    this.tableGfx.strokeRoundedRect(
      tableLeft,
      startY - 6 * scale,
      tableWidth,
      tableHeight,
      14 * scale,
    );

    for (let r = 0; r < rows; r++) {
      const rowTop = rowsTop + r * rowHeight;
      if (r % 2 === 0) {
        this.tableGfx.fillStyle(0xffffff, 0.035);
        this.tableGfx.fillRect(tableLeft + 8 * scale, rowTop, tableWidth - 16 * scale, rowHeight);
      }
      if (r > 0) {
        this.tableGfx.lineStyle(1, 0xffffff, 0.07);
        this.tableGfx.lineBetween(
          tableLeft + 16 * scale,
          rowTop,
          tableRight - 16 * scale,
          rowTop,
        );
      }
    }

    if (twoColumns) {
      const middle = tableLeft + tableWidth / 2;
      this.tableGfx.lineStyle(1, 0xffffff, 0.07);
      this.tableGfx.lineBetween(middle, rowsTop, middle, rowsTop + rows * rowHeight);
    }

    for (let i = 0; i < this.statLabels.length; i++) {
      const col = twoColumns && i >= 4 ? 1 : 0;
      const row = twoColumns && i >= 4 ? i - 4 : i;
      const y = rowsTop + row * rowHeight + rowHeight / 2;
      const colLeft = twoColumns ? tableLeft + (col * tableWidth) / 2 : tableLeft;
      const colRight = twoColumns ? colLeft + tableWidth / 2 : tableRight;

      this.statLabels[i]!.setFontSize(Math.round((compact ? 13 : 14) * scale));
      this.statValues[i]!.setFontSize(Math.round((compact ? 16 : 18) * scale));
      this.statLabels[i]!.setPosition(colLeft + 18 * scale, y);
      this.statValues[i]!.setPosition(colRight - 18 * scale, y);
    }

    this.wallet.setFontSize(Math.round(15 * scale));
    this.wallet.setPosition(width / 2, startY - 22 * scale);

    const buttonScale = scale * (mobile ? 0.8 : 1);
    const buttonY = usable - (compact ? 42 : 62) * scale;
    // Short phones put the rewarded-ad button into the upgrades slot, which
    // leaves just two side buttons in the bottom row.
    const compactRow = mobile && height < 504;

    for (const button of [
      this.againButton,
      this.upgradesButton,
      this.menuButton,
      this.secondChanceButton,
    ]) {
      button.setBaseScale(buttonScale);
    }

    this.upgradesButton.setVisible(!compactRow);
    this.againButton.setPosition(width / 2 - 200 * scale, buttonY);
    this.upgradesButton.setPosition(width / 2, buttonY);
    this.menuButton.setPosition(width / 2 + 180 * scale, buttonY);

    const tableBottom = startY - 6 * scale + tableHeight;
    const secondY =
      tableBottom +
      (mobile ? (compact ? 28 : 44) : (compact ? 36 : 46)) * scale;

    this.status.setFontSize(Math.round(13 * scale));
    // Keep the wider rewarded button above the bottom row on every screen.
    this.secondChanceButton.setPosition(width / 2, secondY);
    this.status.setPosition(width / 2, secondY + (mobile ? 30 : 38) * scale);
  };

  private drawBackdrop(width: number, height: number): void {
    const g = this.backdrop;
    g.clear();
    g.fillStyle(0x0a0512, 1);
    g.fillRect(0, 0, width, height);
    g.fillGradientStyle(0x1a0b2e, 0x1a0b2e, 0xff2a85, 0xff7b00, 1);
    g.fillRect(0, 0, width, height * 0.36);
    g.fillStyle(0x0a0512, 0.55);
    g.fillRect(0, height * 0.3, width, height * 0.7);
    g.fillStyle(0xff2a85, 0.75);
    g.fillRect(0, height * 0.36, width, 1);
  }

  private setBusy(value: boolean): void {
    this.busy = value;
    this.againButton.setEnabled(!value);
    this.upgradesButton.setEnabled(!value);
    this.menuButton.setEnabled(!value);
    this.secondChanceButton.setEnabled(!value && this.secondChanceButton.container.visible);
  }

  private async secondChance(): Promise<void> {
    if (this.busy) return;
    this.services.audio.uiClick();

    const session = getRunSession();
    if (!session || session.usedSecondChance) return;

    this.setBusy(true);
    this.status
      .setText(this.services.i18n.t('ad.loading'))
      .setColor('#9df7ff')
      .setVisible(true);

    const ok = await this.services.ads.showRewarded();

    if (ok) {
      reviveRun(session);
      this.scene.start('Game', { resume: true });
      return;
    }

    this.setBusy(false);
    this.status
      .setText(this.services.i18n.t('ad.failed'))
      .setColor('#ff3b30')
      .setVisible(true);
  }

  private async playAgain(): Promise<void> {
    if (this.busy) return;
    this.services.audio.uiClick();
    this.setBusy(true);

    if (this.services.ads.canShowInterstitial) {
      this.status
        .setText(this.services.i18n.t('ad.loading'))
        .setColor('#9df7ff')
        .setVisible(true);
      await this.services.ads.showInterstitial();
    }

    clearRunSession();
    this.scene.start('Game');
  }

  private readonly onEnter = (): void => {
    void this.playAgain();
  };

  private readonly openUpgrades = (): void => {
    if (this.busy) return;
    this.services.audio.uiClick();
    clearRunSession();
    this.scene.start('Upgrades');
  };

  private readonly openMenu = (): void => {
    if (this.busy) return;
    this.services.audio.uiClick();
    clearRunSession();
    this.scene.start('Menu');
  };

  private readonly onShutdown = (): void => {
    this.scale.off(Phaser.Scale.Events.RESIZE, this.layout);
    this.input.keyboard?.off('keydown-ENTER', this.onEnter);
    this.input.keyboard?.off('keydown-ESC', this.openMenu);
    this.statLabels.length = 0;
    this.statValues.length = 0;
  };
}
