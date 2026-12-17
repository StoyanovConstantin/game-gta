import Phaser from 'phaser';
import { clamp } from '../../core/math';
import { VISUALS, type VisualKey } from '../../content/visuals';
import { LAYER } from '../../render/depth';
import { EntityLayer } from '../../render/entityLayer';
import { project, type ViewTransform } from '../../render/projection';
import type { VisualProvider, VisualVariant } from '../../render/visuals';
import { hideBootScreen } from '../../services/bootScreen';
import { VISUALS_KEY } from '../registry';
import { getServices } from '../services';
import { createButton, type ButtonHandle } from '../ui/button';

interface Row {
  keys: VisualKey[];
  spacing: number;
  height: number;
  /** Pixels between the row baseline and the key label. Defaults to 9. */
  labelOffset?: number;
}

interface Item {
  key: VisualKey;
  x: number;
  y: number;
  labelOffset: number;
  label: Phaser.GameObjects.Text;
  size: Phaser.GameObjects.Text;
}

/** 4.6 instead of 4.60, 8 instead of 8.00. */
function formatMeters(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** Ten screen pixels per world meter: 1:1 with the in-game camera at rest. */
const ZOOM = 10;
const TOP_PADDING = 92;
const BOTTOM_PADDING = 92;

const ROWS: Row[] = [
  {
    keys: ['veh.player', 'veh.player.sunset', 'veh.player.neon', 'veh.player.midnight'],
    spacing: 14,
    height: 14,
  },
  {
    keys: [
      'veh.sedan.a',
      'veh.sedan.b',
      'veh.hatch.a',
      'veh.hatch.b',
      'veh.suv.a',
      'veh.van.a',
      'veh.police',
      'veh.police.speed',
      'veh.police.heavy',
    ],
    spacing: 13,
    height: 14,
  },
  { keys: ['bld.strip.artdeco', 'bld.strip.hotel', 'bld.strip.cafe'], spacing: 36, height: 36 },
  { keys: ['bld.strip.shop', 'bld.docks.warehouse', 'bld.docks.crane'], spacing: 36, height: 36 },
  { keys: ['bld.docks.office', 'bld.docks.depot', 'bld.heights.tower'], spacing: 36, height: 36 },
  { keys: ['bld.heights.condo', 'bld.heights.pool', 'bld.heights.mall'], spacing: 36, height: 36 },
  { keys: ['lm.strip.tower', 'lm.strip.theatre', 'lm.docks.crane'], spacing: 36, height: 52 },
  {
    keys: [
      'prp.light.a',
      'prp.planter',
      'prp.bin.a',
      'prp.trafficlight.a',
      'prp.stopsign.a',
      'prp.roadsign.a',
      'prp.roadsign.b',
      'prp.barrier.a',
    ],
    spacing: 12,
    height: 16,
  },
  {
    keys: ['prp.palm.a', 'prp.palm.b', 'prp.palm.c'],
    spacing: 18,
    height: 18,
  },
  { keys: ['fx.heart', 'fx.nitro', 'fx.star'], spacing: 16, height: 14 },
  {
    keys: [
      'gnd.road.straight',
      'gnd.road.asphalt',
      'gnd.road.corner',
      'gnd.road.cross',
      'gnd.road.crosswalk',
      'gnd.sidewalk',
    ],
    spacing: 15,
    height: 14,
    // Ground tiles are centred on the baseline, so their labels go below the
    // tile instead of just under it.
    labelOffset: 48,
  },
  {
    keys: ['gnd.plaza', 'gnd.grass', 'gnd.sand', 'gnd.water'],
    spacing: 15,
    height: 14,
    labelOffset: 48,
  },
  {
    keys: ['gnd.beachEdge', 'gnd.foam'],
    spacing: 15,
    height: 10,
    labelOffset: 24,
  },
  {
    keys: ['gnd.roadVerge.n', 'gnd.roadVerge.s', 'gnd.roadVerge.e', 'gnd.roadVerge.w'],
    spacing: 12,
    height: 12,
    labelOffset: 48,
  },
  { keys: ['fx.glow', 'fx.package'], spacing: 12, height: 12 },
];

/**
 * `?scene=showcase` — every visual key in game scale, so scale/pivot/colour
 * problems are caught before an asset reaches the city (docs/ASSET-CONTRACT.md §8).
 */
export class ShowcaseScene extends Phaser.Scene {
  private visuals!: VisualProvider;
  private entities!: EntityLayer;
  private baseline!: Phaser.GameObjects.Graphics;

  private readonly items: Item[] = [];
  private readonly rowBases: number[] = [];
  private contentHeight = 0;
  private scroll = 0;
  private variant: VisualVariant = 'night';
  private variantButton: ButtonHandle | null = null;

  private dragStartY = 0;
  private dragStartScroll = 0;
  private dragging = false;

  constructor() {
    super('Showcase');
  }

  create(): void {
    const services = getServices();
    hideBootScreen();
    services.lifecycle.ready();
    void services.platform.hideBanner();

    this.cameras.main.setBackgroundColor('#191126');
    this.visuals = this.registry.get(VISUALS_KEY) as VisualProvider;
    this.variant =
      new URLSearchParams(window.location.search).get('tod') === 'day' ? 'day' : 'night';

    this.baseline = this.add.graphics().setDepth(LAYER.decal);
    this.entities = new EntityLayer(this, this.visuals);

    let cursor = 0;
    for (const row of ROWS) {
      const base = cursor + row.height - 2;
      this.rowBases.push(base);

      const totalWidth = row.spacing * (row.keys.length - 1);
      row.keys.forEach((key, index) => {
        const x = -totalWidth / 2 + index * row.spacing;
        const label = this.add
          .text(0, 0, key, {
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
            fontSize: '12px',
            color: '#b9a8d8',
          })
          .setOrigin(0.5, 0)
          .setDepth(LAYER.ui);
        const size = this.add
          .text(0, 0, this.describeSize(key), {
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
            fontSize: '9px',
            color: '#7ce8d8',
            align: 'center',
            lineSpacing: 1,
          })
          .setOrigin(0.5, 0)
          .setDepth(LAYER.ui)
          .setAlpha(0.85);
        this.items.push({ key, x, y: base, labelOffset: row.labelOffset ?? 9, label, size });
      });

      cursor += row.height;
    }
    this.contentHeight = cursor;

    const i18n = services.i18n;

    const header = this.add
      .rectangle(0, 0, this.scale.width, 64, 0x12081f, 0.85)
      .setOrigin(0, 0)
      .setDepth(LAYER.ui - 1);
    header.name = 'header';

    this.add
      .text(this.scale.width / 2, 20, i18n.t('showcase.title'), {
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#ff2a85',
      })
      .setOrigin(0.5, 0)
      .setDepth(LAYER.ui);

    const hint = this.add
      .text(this.scale.width / 2, this.scale.height - 26, i18n.t('showcase.hint'), {
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        fontSize: '13px',
        color: '#ffd9f0',
      })
      .setOrigin(0.5, 0)
      .setAlpha(0.7)
      .setDepth(LAYER.ui);
    hint.name = 'hint';

    const back = createButton(this, {
      x: 86,
      y: 36,
      label: i18n.t('common.back'),
      width: 140,
      height: 40,
      fontSize: 16,
      onClick: this.goBack,
    });
    back.container.setDepth(LAYER.ui);

    this.variantButton = createButton(this, {
      x: this.scale.width - 130,
      y: 36,
      label: this.variantLabel(),
      width: 210,
      height: 40,
      fontSize: 15,
      onClick: this.toggleVariant,
    });
    this.variantButton.container.setDepth(LAYER.ui);

    this.input.on('wheel', this.onWheel);
    this.input.on('pointerdown', this.onPointerDown);
    this.input.on('pointermove', this.onPointerMove);
    this.input.on('pointerup', this.onPointerUp);
    this.input.keyboard?.on('keydown-ESC', this.goBack);
    this.input.keyboard?.on('keydown-D', this.toggleVariant);
    this.input.keyboard?.on('keydown-UP', this.onScrollKeyUp);
    this.input.keyboard?.on('keydown-DOWN', this.onScrollKeyDown);

    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown);
  }

  override update(): void {
    this.renderScene();
  }

  private renderScene(): void {
    const { width } = this.scale;
    const view: ViewTransform = {
      x: 0,
      y: 0,
      zoom: ZOOM,
      cx: width / 2,
      cy: TOP_PADDING - this.scroll,
    };

    this.baseline.clear();
    this.baseline.lineStyle(1, 0x3a2b52, 1);
    for (const base of this.rowBases) {
      const left = project(view, -70, base);
      const right = project(view, 70, base);
      this.baseline.lineBetween(left.x, left.y, right.x, right.y);
    }

    for (const item of this.items) {
      this.entities.sync(
        `showcase:${item.key}`,
        item.key,
        { x: item.x, y: item.y, angle: 0 },
        view,
        undefined,
        this.variant,
      );
      const point = project(view, item.x, item.y);
      item.label.setPosition(point.x, point.y + item.labelOffset);
      item.size.setPosition(point.x, point.y + item.labelOffset + 13);
    }
  }

  private variantLabel(): string {
    const key = this.variant === 'night' ? 'showcase.showDay' : 'showcase.showNight';
    return getServices().i18n.t(key);
  }

  private readonly toggleVariant = (): void => {
    getServices().audio.uiClick();
    this.variant = this.variant === 'night' ? 'day' : 'night';
    this.variantButton?.setLabel(this.variantLabel());
    this.renderScene();
  };

  /** World footprint and the actual texture frame, e.g. `4.6×1.9×1.45 м / 221×110 px`. */
  private describeSize(key: VisualKey): string {
    const def = VISUALS[key];
    const visual = this.visuals.view(key);
    const frame = this.textures.getFrame(visual.texture, visual.frame ?? '__BASE');
    const width = formatMeters(def.size.w);
    const depth = formatMeters(def.size.d);
    const world =
      def.size.h > 0
        ? `${width}×${depth}×${formatMeters(def.size.h)} м`
        : `${width}×${depth} м`;
    return `${world}\n${frame.width}×${frame.height} px`;
  }

  private maxScroll(): number {
    return Math.max(0, this.contentHeight * ZOOM + TOP_PADDING + BOTTOM_PADDING - this.scale.height);
  }

  private readonly layout = (): void => {
    const { width, height } = this.scale;
    const header = this.children.getByName('header');
    if (header instanceof Phaser.GameObjects.Rectangle) {
      header.setSize(width, 64);
    }
    const hint = this.children.getByName('hint');
    if (hint instanceof Phaser.GameObjects.Text) {
      hint.setPosition(width / 2, height - 26);
    }
    this.scroll = clamp(this.scroll, 0, this.maxScroll());
    this.variantButton?.setPosition(width - 130, 36);
  };

  private readonly onWheel = (
    _pointer: Phaser.Input.Pointer,
    _over: Phaser.GameObjects.GameObject[],
    _dx: number,
    dy: number,
  ): void => {
    this.scroll = clamp(this.scroll + dy * 0.7, 0, this.maxScroll());
  };

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer): void => {
    if (pointer.y < 70) return;
    this.dragStartY = pointer.y;
    this.dragStartScroll = this.scroll;
    this.dragging = false;
  };

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (!pointer.isDown) return;
    if (pointer.y < 70) return;
    const delta = pointer.y - this.dragStartY;
    if (Math.abs(delta) > 4) this.dragging = true;
    if (this.dragging) {
      this.scroll = clamp(this.dragStartScroll - delta, 0, this.maxScroll());
    }
  };

  private readonly onPointerUp = (): void => {
    this.dragging = false;
  };

  private readonly onScrollKeyUp = (): void => {
    this.scroll = clamp(this.scroll - 120, 0, this.maxScroll());
  };

  private readonly onScrollKeyDown = (): void => {
    this.scroll = clamp(this.scroll + 120, 0, this.maxScroll());
  };

  private readonly goBack = (): void => {
    getServices().audio.uiClick();
    this.scene.start('Menu');
  };

  private readonly onShutdown = (): void => {
    this.scale.off(Phaser.Scale.Events.RESIZE, this.layout);
    this.input.off('wheel', this.onWheel);
    this.input.off('pointerdown', this.onPointerDown);
    this.input.off('pointermove', this.onPointerMove);
    this.input.off('pointerup', this.onPointerUp);
    this.input.keyboard?.off('keydown-ESC', this.goBack);
    this.input.keyboard?.off('keydown-D', this.toggleVariant);
    this.input.keyboard?.off('keydown-UP', this.onScrollKeyUp);
    this.input.keyboard?.off('keydown-DOWN', this.onScrollKeyDown);
    this.entities.clear();
    this.items.length = 0;
    this.rowBases.length = 0;
  };
}
