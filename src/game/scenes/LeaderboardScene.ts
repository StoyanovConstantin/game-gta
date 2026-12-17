import Phaser from 'phaser';
import type { LeaderboardEntry } from '../../platform/types';
import { LAYER } from '../../render/depth';
import type { LeaderboardData } from '../../services/leaderboard';
import { getServices } from '../services';
import { createButton, type ButtonHandle } from '../ui/button';
import { uiScale } from '../ui/scale';

const SANS = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const MAX_ROWS = 11;

/** Top players by best run cash; local benchmark when the SDK has no board. */
export class LeaderboardScene extends Phaser.Scene {
  private services = getServices();

  private backdrop!: Phaser.GameObjects.Graphics;
  private rowsGfx!: Phaser.GameObjects.Graphics;
  private title!: Phaser.GameObjects.Text;
  private subtitle!: Phaser.GameObjects.Text;
  private loadingText!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private rankTexts: Phaser.GameObjects.Text[] = [];
  private nameTexts: Phaser.GameObjects.Text[] = [];
  private scoreTexts: Phaser.GameObjects.Text[] = [];

  private loginButton!: ButtonHandle;
  private backButton!: ButtonHandle;

  private board: LeaderboardData | null = null;
  private displayed: LeaderboardEntry[] = [];
  private bannerHeight = 0;
  private busy = false;

  constructor() {
    super('Leaderboard');
  }

  create(): void {
    this.services = getServices();
    this.busy = false;
    this.cameras.main.setBackgroundColor('#0a0512');
    this.bannerHeight = this.services.platform.getBannerHeight();
    void this.services.platform.hideBanner();

    this.backdrop = this.add.graphics().setDepth(LAYER.ground);
    this.rowsGfx = this.add.graphics().setDepth(LAYER.ground + 1);

    this.title = this.add
      .text(0, 0, this.services.i18n.t('leaderboard.title'), {
        fontFamily: SANS,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffd9a0',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui);

    this.subtitle = this.add
      .text(0, 0, '', {
        fontFamily: SANS,
        fontSize: '14px',
        color: '#9df7ff',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui);

    this.loadingText = this.add
      .text(0, 0, this.services.i18n.t('leaderboard.loading'), {
        fontFamily: MONO,
        fontSize: '14px',
        color: '#8a7aa8',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui);

    this.hintText = this.add
      .text(0, 0, '', {
        fontFamily: SANS,
        fontSize: '13px',
        color: '#8a7aa8',
        align: 'center',
        wordWrap: { width: 420 },
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui);

    for (let i = 0; i < MAX_ROWS; i++) {
      this.rankTexts.push(this.cell(MONO, '15px', '#8a7aa8', 1));
      this.nameTexts.push(this.cell(SANS, '15px', '#ffdcf0', 0));
      this.scoreTexts.push(this.cell(MONO, '15px', '#39ff88', 1));
    }

    this.loginButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('settings.login'),
      width: 150,
      height: 40,
      fontSize: 14,
      onClick: () => void this.login(),
    });
    this.backButton = createButton(this, {
      x: 0,
      y: 0,
      label: this.services.i18n.t('common.back'),
      width: 140,
      height: 40,
      fontSize: 15,
      onClick: this.goBack,
    });
    this.loginButton.container.setDepth(LAYER.ui);
    this.backButton.container.setDepth(LAYER.ui);

    this.input.keyboard?.on('keydown-ESC', this.goBack);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown);

    this.layout();
    this.applyVisibility();
    void this.fetchBoard();
  }

  private cell(
    fontFamily: string,
    fontSize: string,
    color: string,
    originX: number,
  ): Phaser.GameObjects.Text {
    return this.add
      .text(0, 0, '', { fontFamily, fontSize, color })
      .setOrigin(originX, 0.5)
      .setDepth(LAYER.ui)
      .setVisible(false);
  }

  private async fetchBoard(): Promise<void> {
    this.loadingText.setVisible(true);
    this.hintText.setVisible(false);
    try {
      this.board = await this.services.leaderboard.load();
    } catch (error) {
      console.warn('[sunset] leaderboard load failed', error);
      this.board = null;
    }
    this.loadingText.setVisible(false);
    this.applyVisibility();
    this.layout();
  }

  private applyVisibility(): void {
    this.refreshRows();
    const rows = this.displayed.length;

    const authorized = this.services.save.isAuthorized;
    const canLogin = this.services.leaderboard.canLogin;
    this.loginButton.setVisible(canLogin);
    this.hintText.setVisible(canLogin || !authorized);

    if (this.board) {
      const source = this.services.i18n.t(
        this.board.source === 'platform' ? 'leaderboard.online' : 'leaderboard.local',
      );
      const own =
        this.board.playerRank !== null
          ? this.services.i18n.t('leaderboard.yourRank', {
              rank: this.board.playerRank,
              cash: this.board.playerScore,
            })
          : this.services.i18n.t('leaderboard.noScore');
      this.subtitle.setText(`${source} · ${own}`);
    } else {
      this.subtitle.setText(this.services.i18n.t('leaderboard.error'));
    }

    this.hintText.setText(
      canLogin ? this.services.i18n.t('leaderboard.guestHint') : '',
    );

    if (rows === 0 && this.board) {
      this.hintText.setText(this.services.i18n.t('leaderboard.empty')).setVisible(true);
    }
  }

  /**
   * Short screens show the top of the board plus the player's own row, so the
   * table never runs into the hint/buttons. Desktop can show all 11 rows.
   */
  private refreshRows(): void {
    const all = this.board?.rows ?? [];
    const compact = this.scale.height / uiScale(this.scale.width, this.scale.height) < 560;
    const max = compact ? 9 : MAX_ROWS;

    let rows = all;
    if (all.length > max) {
      const own = all.find((row) => row.isPlayer);
      const top = all.slice(0, own ? max - 1 : max);
      rows = own && !top.includes(own) ? [...top, own] : all.slice(0, max);
    }
    this.displayed = rows;

    for (let i = 0; i < MAX_ROWS; i++) {
      const row = rows[i];
      this.rankTexts[i]!.setVisible(Boolean(row));
      this.nameTexts[i]!.setVisible(Boolean(row));
      this.scoreTexts[i]!.setVisible(Boolean(row));
      if (!row) continue;

      const name =
        row.isPlayer && !this.services.save.isAuthorized && this.board?.source === 'local'
          ? this.services.i18n.t('menu.guest')
          : row.name;
      this.rankTexts[i]!.setText(`${row.rank}.`);
      this.nameTexts[i]!.setText(name);
      this.scoreTexts[i]!.setText(`$${row.score}`);
      this.nameTexts[i]!.setColor(row.isPlayer ? '#9df7ff' : '#ffdcf0');
      this.scoreTexts[i]!.setColor(row.isPlayer ? '#ffd9a0' : '#39ff88');
    }
  }

  private async login(): Promise<void> {
    if (this.busy) return;
    this.services.audio.uiClick();
    this.busy = true;
    this.loginButton.setEnabled(false);
    this.hintText.setText(this.services.i18n.t('settings.loginWait')).setVisible(true);

    const ok = await this.services.leaderboard.login();
    this.busy = false;
    this.loginButton.setEnabled(true);

    if (ok) {
      await this.fetchBoard();
    } else {
      this.hintText.setText(this.services.i18n.t('settings.loginFailed')).setVisible(true);
    }
  }

  private readonly layout = (): void => {
    const { width, height } = this.scale;
    const scale = uiScale(width, height);
    const compact = height / scale < 560;
    const usable = Math.max(300, height - this.bannerHeight);

    this.drawBackdrop(width, height);

    this.title.setFontSize(Math.round((compact ? 22 : 30) * scale));
    this.title.setPosition(width / 2, (compact ? 22 : 34) * scale);

    this.subtitle.setFontSize(Math.round((compact ? 11 : 14) * scale));
    this.subtitle.setPosition(width / 2, (compact ? 44 : 62) * scale);

    this.loadingText.setFontSize(Math.round((compact ? 12 : 14) * scale));
    this.loadingText.setPosition(width / 2, usable * 0.5);

    const startY = (compact ? 70 : 104) * scale;
    const rowHeight = (compact ? 23 : 32) * scale;
    const rankX = width * 0.2;
    const nameX = width * 0.27;
    const scoreX = width * 0.82;

    this.rowsGfx.clear();
    this.refreshRows();

    for (let i = 0; i < MAX_ROWS; i++) {
      const y = startY + rowHeight * i + rowHeight / 2;
      const row = this.displayed[i];

      if (row?.isPlayer) {
        this.rowsGfx.fillStyle(0xff2a85, 0.12);
        this.rowsGfx.fillRoundedRect(
          width * 0.13,
          y - rowHeight / 2 + 1,
          width * 0.74,
          rowHeight - 2,
          6,
        );
      }

      this.rankTexts[i]!.setFontSize(Math.round((compact ? 12 : 15) * scale));
      this.nameTexts[i]!.setFontSize(Math.round((compact ? 12 : 15) * scale));
      this.scoreTexts[i]!.setFontSize(Math.round((compact ? 12 : 15) * scale));

      this.rankTexts[i]!.setPosition(rankX, y);
      this.nameTexts[i]!.setPosition(nameX, y);
      this.scoreTexts[i]!.setPosition(scoreX, y);
    }

    this.hintText.setFontSize(Math.round(12 * scale));
    this.hintText.setPosition(width / 2, usable - 76 * scale);
    this.hintText.setWordWrapWidth(Math.min(width - 32, 440) * scale);
    this.hintText.setVisible(this.hintText.text.length > 0);

    this.loginButton.setBaseScale(scale);
    this.backButton.setBaseScale(scale);
    this.loginButton.setPosition(width / 2 + 100 * scale, usable - 26 * scale);
    this.backButton.setPosition(width / 2 - 100 * scale, usable - 26 * scale);
  };

  private drawBackdrop(width: number, height: number): void {
    const g = this.backdrop;
    g.clear();
    g.fillStyle(0x0a0512, 1);
    g.fillRect(0, 0, width, height);
    g.fillGradientStyle(0x1a0b2e, 0x1a0b2e, 0x1d1029, 0x0a0512, 1);
    g.fillRect(0, 0, width, height);
    g.lineStyle(1, 0xffd9a0, 0.1);
    for (let y = 0; y < height; y += 40) g.lineBetween(0, y, width, y);
  }

  private readonly goBack = (): void => {
    this.services.audio.uiClick();
    this.scene.start('Menu');
  };

  private readonly onShutdown = (): void => {
    this.scale.off(Phaser.Scale.Events.RESIZE, this.layout);
    this.input.keyboard?.off('keydown-ESC', this.goBack);
    this.rankTexts.length = 0;
    this.nameTexts.length = 0;
    this.scoreTexts.length = 0;
  };
}

