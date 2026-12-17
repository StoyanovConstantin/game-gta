import Phaser from 'phaser';
import {
  MAX_UPGRADE_LEVEL,
  UPGRADES,
  UPGRADE_KEYS,
  type UpgradeKey,
} from '../../content/balance';
import { SKINS, SKIN_PRICE, type SkinId } from '../../content/skins';
import { LAYER } from '../../render/depth';
import type { VisualProvider } from '../../render/visuals';
import { VISUALS_KEY } from '../registry';
import { getServices } from '../services';
import { createButton, type ButtonHandle } from '../ui/button';
import { uiScale } from '../ui/scale';

const SANS = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const ACCENTS: Record<UpgradeKey, number> = {
  engine: 0xff2a85,
  tires: 0x00f0ff,
  armor: 0x39ff88,
  throw: 0xffd9a0,
  nitro: 0x9a6bff,
  minimap: 0x9df7ff,
};

type Tab = 'upgrades' | 'skins';

interface Card {
  key: UpgradeKey;
  title: Phaser.GameObjects.Text;
  level: Phaser.GameObjects.Text;
  effect: Phaser.GameObjects.Text;
  button: ButtonHandle;
}

interface SkinCard {
  id: SkinId;
  title: Phaser.GameObjects.Text;
  preview: Phaser.GameObjects.Image;
  /** Unrotated display size in meters. */
  width: number;
  height: number;
  /** Base orientation of the art (e.g. -90° for a +Y-facing sprite). */
  rotation: number;
  button: ButtonHandle;
}

/** Permanent upgrades and cosmetic car skins, bought from run earnings. */
export class UpgradesScene extends Phaser.Scene {
  private services = getServices();
  private backdrop!: Phaser.GameObjects.Graphics;
  private cardsGfx!: Phaser.GameObjects.Graphics;
  private title!: Phaser.GameObjects.Text;
  private wallet!: Phaser.GameObjects.Text;
  private backButton!: ButtonHandle;
  private modeButton!: ButtonHandle;
  private skinHint!: Phaser.GameObjects.Text;
  private readonly cards: Card[] = [];
  private readonly skinCards: SkinCard[] = [];
  private mode: Tab = 'upgrades';

  private content!: Phaser.GameObjects.Container;
  private contentMaskShape!: Phaser.GameObjects.Graphics;
  private headerBlocker!: Phaser.GameObjects.Zone;
  private scrollBar!: Phaser.GameObjects.Graphics;
  private scroll = 0;
  private scrollMax = 0;
  private scrollViewTop = 0;
  private scrollViewHeight = 0;
  private scrollBarWidth = 0;
  private scrollBarScale = 1;
  private dragPointer: number | null = null;
  private dragStartY = 0;
  private dragStartScroll = 0;

  constructor() {
    super('Upgrades');
  }

  create(): void {
    this.mode = 'upgrades';
    this.scroll = 0;
    this.scrollMax = 0;
    this.dragPointer = null;
    this.cameras.main.setBackgroundColor('#0a0512');
    void this.services.platform.hideBanner();
    this.backdrop = this.add.graphics().setDepth(LAYER.ground);

    // Card content lives in one scrollable container; the header stays fixed.
    this.content = this.add.container(0, 0).setDepth(LAYER.ground + 2);
    this.cardsGfx = this.add.graphics();
    this.content.add(this.cardsGfx);
    this.contentMaskShape = this.make.graphics({}, false);
    this.content.setMask(this.contentMaskShape.createGeometryMask());
    this.headerBlocker = this.add
      .zone(0, 0, 1, 1)
      .setOrigin(0, 0)
      .setDepth(LAYER.ground + 3)
      .setInteractive();
    this.scrollBar = this.add.graphics().setDepth(LAYER.ui - 1);

    this.title = this.add
      .text(0, 0, this.services.i18n.t('upgrades.title'), {
        fontFamily: SANS,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ff2a85',
      })
      .setOrigin(0.5, 0)
      .setDepth(LAYER.ui);

    this.wallet = this.add
      .text(0, 0, '', {
        fontFamily: MONO,
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#39ff88',
      })
      .setOrigin(0.5, 0)
      .setDepth(LAYER.ui);

    for (const key of UPGRADE_KEYS) {
      const cardTitle = this.add
        .text(0, 0, this.services.i18n.t(`upgrade.${key}`), {
          fontFamily: SANS,
          fontSize: '17px',
          fontStyle: 'bold',
          color: '#ffdcf0',
        })
        .setDepth(LAYER.ui);

      const level = this.add
        .text(0, 0, '', {
          fontFamily: MONO,
          fontSize: '12px',
          color: '#8a7aa8',
        })
        .setOrigin(1, 0)
        .setDepth(LAYER.ui);

      const effect = this.add
        .text(0, 0, this.services.i18n.t(`upgrade.${key}.effect`), {
          fontFamily: SANS,
          fontSize: '12px',
          color: '#b9a8d8',
        })
        .setDepth(LAYER.ui);

      const button = createButton(this, {
        x: 0,
        y: 0,
        label: '',
        width: 220,
        height: 34,
        fontSize: 14,
        onClick: () => this.buy(key),
      });
      button.container.setDepth(LAYER.ground + 2);

      this.cards.push({ key, title: cardTitle, level, effect, button });
      this.content.add([cardTitle, level, effect, button.container]);
    }

    const visuals = this.registry.get(VISUALS_KEY) as VisualProvider;
    for (const skin of SKINS) {
      const view = visuals.view(skin.visual, 'e');
      const preview = this.add
        .image(0, 0, view.texture, view.frame)
        .setOrigin(0.5)
        .setDepth(LAYER.ui)
        .setVisible(false);
      preview.setRotation(view.rotationOffset ?? 0);

      const cardTitle = this.add
        .text(0, 0, this.services.i18n.t(skin.nameKey), {
          fontFamily: SANS,
          fontSize: '17px',
          fontStyle: 'bold',
          color: '#ffdcf0',
        })
        .setDepth(LAYER.ui);

      const button = createButton(this, {
        x: 0,
        y: 0,
        label: '',
        width: 220,
        height: 34,
        fontSize: 14,
        onClick: () => this.selectSkin(skin.id),
      });
      button.container.setDepth(LAYER.ground + 2);

      this.skinCards.push({
        id: skin.id,
        title: cardTitle,
        preview,
        width: view.width,
        height: view.height,
        rotation: view.rotationOffset ?? 0,
        button,
      });
      this.content.add([preview, cardTitle, button.container]);
    }

    this.skinHint = this.add
      .text(0, 0, this.services.i18n.t('upgrades.skinHint'), {
        fontFamily: SANS,
        fontSize: '11px',
        color: '#8a7aa8',
      })
      .setOrigin(0.5, 0)
      .setDepth(LAYER.ui)
      .setVisible(false);
    this.content.add(this.skinHint);

    this.backButton = createButton(this, {
      x: 70,
      y: 34,
      label: this.services.i18n.t('common.back'),
      width: 120,
      height: 36,
      fontSize: 15,
      onClick: this.goBack,
    });
    this.backButton.container.setDepth(LAYER.ui);

    this.modeButton = createButton(this, {
      x: 0,
      y: 0,
      label: '',
      width: 150,
      height: 36,
      fontSize: 15,
      onClick: this.toggleMode,
    });
    this.modeButton.container.setDepth(LAYER.ui);

    this.input.keyboard?.on('keydown-ESC', this.goBack);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onScenePointerDown);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onScrollMove);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onScrollUp);
    this.input.on(Phaser.Input.Events.POINTER_WHEEL, this.onWheel);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown);

    this.refresh();
    this.layout();
  }

  private refresh(): void {
    const save = this.services.save;
    this.wallet.setText(this.services.i18n.t('upgrades.wallet', { cash: save.value.cash }));
    this.title.setText(
      this.services.i18n.t(this.mode === 'upgrades' ? 'upgrades.title' : 'upgrades.tab.skins'),
    );
    this.modeButton.setLabel(
      this.services.i18n.t(
        this.mode === 'upgrades' ? 'upgrades.tab.skins' : 'upgrades.tab.upgrades',
      ),
    );

    for (const card of this.cards) {
      const visible = this.mode === 'upgrades';
      card.title.setVisible(visible);
      card.level.setVisible(visible);
      card.effect.setVisible(visible);
      card.button.setVisible(visible);
      if (!visible) {
        card.button.setEnabled(false);
        continue;
      }

      const level = save.value.upgrades[card.key];
      const maxed = level >= MAX_UPGRADE_LEVEL;
      const price = maxed ? 0 : UPGRADES[card.key].prices[level]!;

      card.level.setText(
        this.services.i18n.t('upgrade.level', { level, max: MAX_UPGRADE_LEVEL }),
      );
      card.button.setLabel(
        maxed
          ? this.services.i18n.t('upgrade.max')
          : `${this.services.i18n.t('upgrade.buy')} $${price}`,
      );
      card.button.setEnabled(!maxed && save.value.cash >= price);
    }

    for (const card of this.skinCards) {
      const visible = this.mode === 'skins';
      card.title.setVisible(visible);
      card.preview.setVisible(visible);
      card.button.setVisible(visible);
      if (!visible) {
        card.button.setEnabled(false);
        continue;
      }

      const owned = save.value.ownedSkins.includes(card.id);
      const active = save.value.skin === card.id;
      card.button.setLabel(
        active
          ? this.services.i18n.t('skin.equipped')
          : owned
            ? this.services.i18n.t('skin.equip')
            : this.services.i18n.t('skin.buy', { price: SKIN_PRICE }),
      );
      card.button.setEnabled(!active && (owned || save.value.cash >= SKIN_PRICE));
    }

    this.skinHint.setVisible(this.mode === 'skins');
  }

  private buy(key: UpgradeKey): void {
    const save = this.services.save;
    const level = save.value.upgrades[key];
    if (level >= MAX_UPGRADE_LEVEL) return;

    const price = UPGRADES[key].prices[level]!;
    if (save.value.cash < price) {
      this.services.audio.denied();
      return;
    }

    save.update({
      cash: save.value.cash - price,
      upgrades: { ...save.value.upgrades, [key]: level + 1 },
    });
    void save.flush();
    this.services.audio.purchase();
    this.refresh();
  }

  private selectSkin(id: SkinId): void {
    const save = this.services.save;
    const owned = save.value.ownedSkins.includes(id);

    if (!owned) {
      if (save.value.cash < SKIN_PRICE) {
        this.services.audio.denied();
        return;
      }

      // Keep the owned list in catalog order so saves stay deterministic.
      const ownedSkins = SKINS.map((skin) => skin.id).filter(
        (skinId) => skinId === id || save.value.ownedSkins.includes(skinId),
      );
      save.update({
        cash: save.value.cash - SKIN_PRICE,
        ownedSkins,
        skin: id,
      });
      this.services.audio.purchase();
    } else {
      if (save.value.skin === id) {
        this.services.audio.uiClick();
        return;
      }
      save.update({ skin: id });
      this.services.audio.uiClick();
    }

    void save.flush();
    this.refresh();
  }

  private drawBackdrop(width: number, height: number): void {
    const g = this.backdrop;
    g.clear();
    g.fillStyle(0x0a0512, 1);
    g.fillRect(0, 0, width, height);
    g.fillGradientStyle(0x1a0b2e, 0x1a0b2e, 0x241033, 0x12081f, 1);
    g.fillRect(0, 0, width, height);
    g.lineStyle(1, 0xff2a85, 0.16);
    for (let x = 0; x < width; x += 64) g.lineBetween(x, 0, x, height);
    for (let y = 0; y < height; y += 64) g.lineBetween(0, y, width, y);
  }

  private readonly layout = (): void => {
    const { width, height } = this.scale;
    const scale = uiScale(width, height);
    const compact = height / scale < 560;
    const short = height < 504;

    this.drawBackdrop(width, height);

    this.title.setFontSize(Math.round((compact ? 22 : 30) * scale));
    this.title.setPosition(width / 2, (compact ? 8 : 14) * scale);
    this.wallet.setFontSize(Math.round((compact ? 13 : 16) * scale));
    this.wallet.setPosition(width / 2, (compact ? 38 : 54) * scale);

    this.cardsGfx.clear();
    const contentBottom =
      this.mode === 'upgrades'
        ? this.layoutUpgradeCards(width, height, scale, compact, short)
        : this.layoutSkinCards(width, height, scale, compact, short);

    const viewTop = (compact ? 58 : 78) * scale;
    const viewBottom = height - 8 * scale;
    const viewHeight = Math.max(40, viewBottom - viewTop);
    this.scrollViewTop = viewTop;
    this.scrollViewHeight = viewHeight;
    this.scrollBarWidth = width;
    this.scrollBarScale = scale;
    this.scrollMax = short ? Math.max(0, contentBottom - viewBottom) : 0;
    if (this.scrollMax <= 0) this.scroll = 0;
    this.scroll = Math.min(this.scroll, this.scrollMax);
    this.content.y = -this.scroll;

    this.contentMaskShape.clear();
    this.contentMaskShape.fillStyle(0xffffff, 1);
    this.contentMaskShape.fillRect(0, viewTop, width, viewHeight);

    this.headerBlocker.setPosition(0, 0).setSize(width, viewTop);
    if (this.headerBlocker.input) {
      const hit = this.headerBlocker.input.hitArea as Phaser.Geom.Rectangle;
      hit.setSize(width, viewTop);
    }

    this.drawScrollBar();

    this.backButton.setBaseScale(scale);
    this.backButton.setPosition(68 * scale, (compact ? 26 : 34) * scale);
    this.modeButton.setBaseScale(scale);
    this.modeButton.setPosition(width - 90 * scale, (compact ? 26 : 34) * scale);
  };

  private layoutUpgradeCards(
    width: number,
    height: number,
    scale: number,
    compact: boolean,
    short: boolean,
  ): number {
    const cardW = Math.min(340 * scale, (width - 72 * scale) / 2);
    const gapX = 16 * scale;
    const gapY = (compact ? 8 : 12) * scale;
    const startX = width / 2 - cardW - gapX / 2;
    const startY = (compact ? 62 : 82) * scale;
    // Below 504 px the cards keep their normal height and the menu scrolls
    // instead of squeezing three rows into the viewport.
    const available = height - startY - 10 * scale;
    const nominal = (compact ? 100 : 124) * scale;
    const cardH = short ? nominal : Math.min(nominal, (available - 2 * gapY) / 3);

    this.cards.forEach((card, index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const left = startX + column * (cardW + gapX);
      const top = startY + row * (cardH + gapY);
      const centerX = left + cardW / 2;
      const accent = ACCENTS[card.key];

      this.cardsGfx.fillStyle(0x180d28, 0.94);
      this.cardsGfx.fillRoundedRect(left, top, cardW, cardH, 12 * scale);
      this.cardsGfx.lineStyle(2 * scale, accent, 0.55);
      this.cardsGfx.strokeRoundedRect(left, top, cardW, cardH, 12 * scale);
      this.cardsGfx.fillStyle(accent, 0.9);
      this.cardsGfx.fillRect(left + 14 * scale, top + 10 * scale, 4 * scale, cardH - 20 * scale);

      card.title.setFontSize(Math.round((compact ? 14 : 17) * scale));
      card.title.setPosition(left + 28 * scale, top + 10 * scale);
      card.level.setFontSize(Math.round((compact ? 11 : 12) * scale));
      card.level.setPosition(left + cardW - 14 * scale, top + 12 * scale);
      card.effect.setFontSize(Math.round((compact ? 10 : 12) * scale));
      card.effect.setWordWrapWidth(cardW - 44 * scale);
      card.effect.setPosition(left + 28 * scale, top + (compact ? 32 : 38) * scale);
      card.button.setBaseScale(scale);
      card.button.setPosition(centerX + 6 * scale, top + cardH - 23 * scale);
    });

    return startY + 3 * cardH + 2 * gapY;
  }

  private layoutSkinCards(
    width: number,
    height: number,
    scale: number,
    compact: boolean,
    short: boolean,
  ): number {
    const cardW = Math.min(340 * scale, (width - 72 * scale) / 2);
    const gapX = 16 * scale;
    const gapY = (compact ? 8 : 12) * scale;
    const startX = width / 2 - cardW - gapX / 2;
    const startY = (compact ? 62 : 82) * scale;
    // Leave room for the hint line under the two rows.
    const available = height - startY - 28 * scale;
    const nominal = (compact ? 112 : 150) * scale;
    const cardH = short ? nominal : Math.min(nominal, (available - gapY) / 2);

    this.skinCards.forEach((card, index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const left = startX + column * (cardW + gapX);
      const top = startY + row * (cardH + gapY);
      const centerX = left + cardW / 2;

      this.cardsGfx.fillStyle(0x180d28, 0.94);
      this.cardsGfx.fillRoundedRect(left, top, cardW, cardH, 12 * scale);
      this.cardsGfx.lineStyle(2 * scale, 0xff2a85, 0.5);
      this.cardsGfx.strokeRoundedRect(left, top, cardW, cardH, 12 * scale);

      card.title.setFontSize(Math.round((compact ? 14 : 17) * scale));
      card.title.setPosition(left + 18 * scale, top + 8 * scale);

      const maxW = Math.min(cardW * 0.46, 150 * scale);
      const maxH = cardH * 0.38;
      const sideways = Math.abs(Math.sin(card.rotation)) > 0.5;
      const effectiveW = sideways ? card.height : card.width;
      const effectiveH = sideways ? card.width : card.height;
      const previewScale = Math.min(maxW / effectiveW, maxH / effectiveH);
      card.preview.setDisplaySize(card.width * previewScale, card.height * previewScale);
      card.preview.setPosition(centerX, top + cardH * 0.42);

      card.button.setBaseScale(scale);
      card.button.setPosition(centerX + 6 * scale, top + cardH - 23 * scale);
    });

    const hintY = startY + 2 * (cardH + gapY) + 2 * scale;
    this.skinHint.setFontSize(Math.round(11 * scale));
    this.skinHint.setPosition(width / 2, hintY);
    return hintY + 16 * scale;
  }

  private readonly onScenePointerDown = (
    pointer: Phaser.Input.Pointer,
    currentlyOver: Phaser.GameObjects.GameObject[],
  ): void => {
    if (this.scrollMax <= 0) return;
    if (pointer.y < this.scrollViewTop || pointer.y > this.scrollViewTop + this.scrollViewHeight) {
      return;
    }
    // A card's buy button (or a header control) starts its own press.
    if (currentlyOver.length > 0) return;
    this.dragPointer = pointer.id;
    this.dragStartY = pointer.y;
    this.dragStartScroll = this.scroll;
  };

  private readonly onScrollMove = (pointer: Phaser.Input.Pointer): void => {
    if (pointer.id !== this.dragPointer) return;
    this.setScroll(this.dragStartScroll - (pointer.y - this.dragStartY));
  };

  private readonly onScrollUp = (pointer: Phaser.Input.Pointer): void => {
    if (pointer.id === this.dragPointer) this.dragPointer = null;
  };

  private readonly onWheel = (
    pointer: Phaser.Input.Pointer,
    _over: Phaser.GameObjects.GameObject[],
    _dx: number,
    dy: number,
  ): void => {
    if (this.scrollMax <= 0) return;
    if (pointer.y < this.scrollViewTop || pointer.y > this.scrollViewTop + this.scrollViewHeight) {
      return;
    }
    this.setScroll(this.scroll + dy * 0.6);
  };

  private setScroll(value: number): void {
    const next = Math.max(0, Math.min(this.scrollMax, value));
    if (next === this.scroll) return;
    this.scroll = next;
    this.content.y = -next;
    this.drawScrollBar();
  }

  private drawScrollBar(): void {
    const g = this.scrollBar;
    g.clear();
    if (this.scrollMax <= 0 || this.scrollViewHeight <= 0) return;

    const s = this.scrollBarScale;
    const x = this.scrollBarWidth - 8 * s;
    const top = this.scrollViewTop;
    const height = this.scrollViewHeight;
    g.fillStyle(0x12081f, 0.75);
    g.fillRoundedRect(x, top, 3 * s, height, 2 * s);

    const thumbHeight = Math.max(24 * s, height * (height / (height + this.scrollMax)));
    const t = this.scroll / this.scrollMax;
    const thumbY = top + (height - thumbHeight) * t;
    g.fillStyle(0x00f0ff, 0.75);
    g.fillRoundedRect(x, thumbY, 3 * s, thumbHeight, 2 * s);
  }

  private readonly toggleMode = (): void => {
    this.mode = this.mode === 'upgrades' ? 'skins' : 'upgrades';
    this.scroll = 0;
    this.services.audio.uiClick();
    this.refresh();
    this.layout();
  };

  private readonly goBack = (): void => {
    this.services.audio.uiClick();
    this.scene.start('Menu');
  };

  private readonly onShutdown = (): void => {
    this.scale.off(Phaser.Scale.Events.RESIZE, this.layout);
    this.input.keyboard?.off('keydown-ESC', this.goBack);
    this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onScenePointerDown);
    this.input.off(Phaser.Input.Events.POINTER_MOVE, this.onScrollMove);
    this.input.off(Phaser.Input.Events.POINTER_UP, this.onScrollUp);
    this.input.off(Phaser.Input.Events.POINTER_WHEEL, this.onWheel);
    this.dragPointer = null;
    this.cards.length = 0;
    this.skinCards.length = 0;
  };
}
