import Phaser from 'phaser';
import { CITY } from '../content/balance';
import { DEFAULT_GROUND, type GroundPalette } from '../content/daylight';
import { districtDef } from '../content/districts';
import { VISUALS, isPalmKey, type VisualDef, type VisualKey } from '../content/visuals';
import type { City } from '../sim/city';
import { depthFor, LAYER } from './depth';
import { createLightPool, syncLightPool } from './lights';
import { project, visibleWorldRect, HEIGHT_K, type ViewTransform } from './projection';
import { createCarShadow, syncCarShadow } from './shadow';
import { directionFor, type Direction8, type VisualProvider, type VisualVariant } from './visuals';

const SIDEWALK = CITY.sidewalk;

/** Day/night building switch fades only while the sprite is on screen. */
const BUILDING_FADE_MS = 1800;

/** Explicit surface order; grass has to stay under every other ground layer. */
const SURFACE_DEPTH = {
  grass: LAYER.ground + 2,
  sand: LAYER.ground + 4,
  edge: LAYER.ground + 5,
  water: LAYER.ground + 6,
  foam: LAYER.ground + 8,
  sidewalk: LAYER.ground + 10,
  block: LAYER.ground + 12,
  road: LAYER.ground + 14,
  verge: LAYER.ground + 15,
} as const;

const COLORS = {
  void: 0x0d0a16,
  water: 0x0a2b3a,
  waterDeep: 0x061c28,
  sand: 0x7a5c3a,
  asphalt: 0x2a2338,
  asphaltMajor: 0x302846,
  forest: 0x14251b,
  marking: 0xffe9c4,
  crosswalk: 0xffffff,
} as const;

interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function screenRect(view: ViewTransform, x0: number, y0: number, x1: number, y1: number): ScreenRect {
  const a = project(view, x0, y0);
  const b = project(view, x1, y1);
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
}

interface CullRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function intersects(cull: CullRect, x0: number, y0: number, x1: number, y1: number): boolean {
  return x0 <= cull.right && x1 >= cull.left && y0 <= cull.bottom && y1 >= cull.top;
}

/** Free intervals in `[min, max]` outside a set of blocked bands. */
function gapsBetween(
  bands: readonly (readonly [number, number])[],
  min: number,
  max: number,
): Array<[number, number]> {
  if (max <= min) return [];

  const sorted = [...bands].sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  let cursor = min;

  for (const [start, end] of sorted) {
    if (end <= cursor) continue;
    if (start >= max) break;
    if (start > cursor) out.push([cursor, Math.min(start, max)]);
    cursor = Math.max(cursor, end);
    if (cursor >= max) break;
  }

  if (cursor < max) out.push([cursor, max]);
  return out;
}

/**
 * Draws the generated city: procedural ground (one Graphics) plus pooled
 * sprites for buildings, props and parked cars, sorted by base Y.
 */
export class CityView {
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly markings: Phaser.GameObjects.Graphics;
  private readonly shadows: Phaser.GameObjects.Graphics;
  private readonly sprites = new Map<number, Phaser.GameObjects.Image>();
  private readonly carShadows = new Map<number, Phaser.GameObjects.Image>();
  private readonly propLights = new Map<number, Phaser.GameObjects.Image>();
  private readonly active = new Set<number>();
  private readonly previousActive = new Set<number>();
  private readonly fades = new Map<number, { image: Phaser.GameObjects.Image; elapsed: number }>();
  private readonly visuals: VisualProvider;
  private readonly scene: Phaser.Scene;
  /** Pooled ground surfaces (road and pavement tiles), keyed by texture. */
  private readonly surfaces = new Map<string, Phaser.GameObjects.TileSprite[]>();
  private readonly usedSurfaces = new Set<Phaser.GameObjects.TileSprite>();

  private drawn = 0;
  private created = 0;
  private quality: 'low' | 'high' = 'high';
  private variant: VisualVariant = 'night';
  private groundTint: GroundPalette = DEFAULT_GROUND;
  private lightFactor = 0;

  constructor(scene: Phaser.Scene, visuals: VisualProvider, quality: 'low' | 'high' = 'high') {
    this.scene = scene;
    this.visuals = visuals;
    this.quality = quality;
    this.ground = scene.add.graphics().setDepth(LAYER.ground);
    // Ground surfaces sit between the base fill and the painted markings, so the
    // markings never have to be baked into the tiles.
    this.markings = scene.add.graphics().setDepth(LAYER.ground + 20);
    this.shadows = scene.add.graphics().setDepth(LAYER.decal);
  }

  setQuality(quality: 'low' | 'high'): void {
    this.quality = quality;
  }

  /** Switches building sprites between the night and day texture sets. */
  setVariant(variant: VisualVariant): void {
    this.variant = variant;
  }

  /** Interpolated ground palette from the world clock. */
  setGroundTint(palette: GroundPalette): void {
    this.groundTint = palette;
  }

  /** 0 = daytime, 1 = full night; lamp and traffic-light pools fade in. */
  setLights(factor: number): void {
    this.lightFactor = factor;
    if (factor <= 0.02) {
      for (const light of this.propLights.values()) light.setVisible(false);
    }
  }

  get visibleCount(): number {
    return this.drawn;
  }

  get spriteCount(): number {
    return this.created;
  }

  render(
    city: City,
    view: ViewTransform,
    width: number,
    height: number,
    player: { x: number; y: number },
    time: number,
  ): void {
    const visible = visibleWorldRect(view, width, height);
    const cull: CullRect = {
      left: visible.left - 24,
      top: visible.top - 24,
      right: visible.right + 24,
      bottom: visible.bottom + 56,
    };

    this.usedSurfaces.clear();
    this.markings.clear();
    this.drawGround(city, view, width, height, visible, time);
    this.drawBlockInteriors(city, view, visible);
    this.drawMarkings(city, view, visible);
    if (this.quality === 'high') this.drawCrosswalks(city, view, visible);
    this.hideUnusedSurfaces();

    this.previousActive.clear();
    for (const id of this.active) {
      this.sprites.get(id)?.setVisible(false);
      this.previousActive.add(id);
    }
    this.active.clear();
    for (const shadow of this.carShadows.values()) shadow.setVisible(false);
    for (const light of this.propLights.values()) light.setVisible(false);
    this.shadows.clear();

    let count = 0;

    for (const building of city.buildings) {
      const hw = building.w / 2;
      const hd = building.d / 2;
      if (!intersects(cull, building.x - hw, building.y - hd, building.x + hw, building.y + hd)) continue;

      if (this.quality === 'high') {
        const shadow = screenRect(view, building.x - hw + 5, building.y - hd + 7, building.x + hw + 5, building.y + hd + 7);
        // Three stacked rectangles feather the shadow edge a little.
        for (let layer = 2; layer >= 0; layer--) {
          const grow = layer * 4;
          this.shadows.fillStyle(0x000000, layer === 0 ? 0.22 : 0.04);
          this.shadows.fillRect(
            shadow.x - grow,
            shadow.y - grow,
            shadow.w + grow * 2,
            shadow.h + grow * 2,
          );
        }
      }

      // Fade the building if the player is in its occlusion shadow behind it.
      const baseY = building.y + hd;
      const occludes =
        player.x > building.x - hw - 2 &&
        player.x < building.x + hw + 2 &&
        player.y < baseY + 1 &&
        player.y > baseY - building.d - building.h * HEIGHT_K - 2;

      this.place(building.id, building.key, building.x, baseY, baseY, 0, view, undefined, occludes ? 0.35 : 1);
      count++;
    }

    for (const prop of city.props) {
      if (prop.broken) continue;
      const mapEdge = prop.key === 'prp.barrier.a';
      if (!mapEdge && this.quality === 'low' && prop.id % 3 === 0) continue;

      const size = VISUALS[prop.key].size;
      if (
        !intersects(
          cull,
          prop.x - size.w / 2,
          prop.y - size.d / 2,
          prop.x + size.w / 2,
          prop.y + size.d / 2,
        )
      ) {
        continue;
      }
      const sway = isPalmKey(prop.key)
        ? Math.sin(time * (0.8 + (prop.id % 5) * 0.06) + prop.id * 0.37) * 0.022
        : 0;
      if (this.quality === 'high') this.drawPropShadow(prop, view);
      if (this.lightFactor > 0.02) this.drawPropLight(prop, view);
      this.place(prop.id, prop.key, prop.x, prop.y, prop.depthY ?? prop.y, prop.angle + sway, view, undefined, 1, prop.scale ?? 1);
      count++;
    }

    for (const car of city.parkedCars) {
      if (!intersects(cull, car.x - 3, car.y - 3, car.x + 3, car.y + 3)) continue;
      this.place(car.id, car.key, car.x, car.y, car.y, car.angle, view, directionFor(car.angle));
      count++;
    }

    this.drawn = count;

    // Fades whose building left the screen are resolved silently; nobody can
    // see the swap, so no extra draw is needed.
    for (const [id] of this.fades) {
      if (!this.active.has(id)) this.dropFade(id);
    }
  }

  private place(
    id: number,
    key: VisualKey,
    px: number,
    py: number,
    baseY: number,
    angle: number,
    view: ViewTransform,
    dir?: Direction8,
    alpha = 1,
    scale = 1,
  ): void {
    const def = VISUALS[key] as VisualDef;
    const variant = this.variant === 'day' && def.real?.dayAtlas ? 'day' : 'night';
    const visual = this.visuals.view(key, dir, variant);
    let sprite = this.sprites.get(id);
    const wantedFrame = visual.frame ?? '__BASE';
    const textureChanged =
      Boolean(sprite) &&
      (sprite!.texture.key !== visual.texture || sprite!.frame.name !== wantedFrame);

    if (!sprite) {
      sprite = this.scene.add.image(0, 0, visual.texture, visual.frame);
      sprite.setOrigin(visual.originX, visual.originY);
      this.sprites.set(id, sprite);
      this.created++;
    } else if (textureChanged) {
      if (this.previousActive.has(id)) {
        // The building is on screen: fade the new atlas copy in over the old
        // one instead of popping. Off-screen buildings below swap instantly.
        let fade = this.fades.get(id);
        if (!fade) {
          const image = this.scene.add
            .image(0, 0, visual.texture, visual.frame)
            .setOrigin(visual.originX, visual.originY);
          fade = { image, elapsed: 0 };
          this.fades.set(id, fade);
        } else if (
          fade.image.texture.key !== visual.texture ||
          fade.image.frame.name !== wantedFrame
        ) {
          fade.image
            .setTexture(visual.texture, visual.frame)
            .setOrigin(visual.originX, visual.originY);
          fade.elapsed = 0;
        }
      } else {
        sprite.setTexture(visual.texture, visual.frame);
        sprite.setOrigin(visual.originX, visual.originY);
        this.dropFade(id);
      }
    }

    if (sprite && !textureChanged) this.dropFade(id);

    const point = project(view, px, py);
    sprite.setPosition(point.x, point.y);
    sprite.setDisplaySize(visual.width * scale * view.zoom, visual.height * scale * view.zoom);
    sprite.setRotation(angle + (visual.rotationOffset ?? 0));
    sprite.setDepth(depthFor(baseY));

    const fade = this.fades.get(id);
    if (fade) {
      fade.elapsed += Math.min(50, this.scene.game.loop.delta);
      const t = Math.min(1, Math.max(0, fade.elapsed / BUILDING_FADE_MS));
      fade.image
        .setPosition(point.x, point.y)
        .setDisplaySize(visual.width * scale * view.zoom, visual.height * scale * view.zoom)
        .setRotation(angle + (visual.rotationOffset ?? 0))
        .setDepth(depthFor(baseY) + 0.01)
        .setAlpha(alpha * t)
        .setVisible(true);

      if (t >= 1) {
        sprite.setTexture(fade.image.texture.key, fade.image.frame.name);
        sprite.setOrigin(fade.image.originX, fade.image.originY);
        this.dropFade(id);
      }
    }

    sprite.setAlpha(alpha);
    sprite.setVisible(true);
    this.active.add(id);

    // Parked cars share the same soft contact shadow as the moving traffic.
    if (this.quality === 'high' && key.startsWith('veh.')) {
      let shadow = this.carShadows.get(id);
      if (!shadow) {
        shadow = createCarShadow(this.scene);
        this.carShadows.set(id, shadow);
      }
      syncCarShadow(
        shadow,
        point,
        view,
        visual.width * scale,
        visual.height * scale,
        sprite.rotation,
      );
    }
  }

  private dropFade(id: number): void {
    const fade = this.fades.get(id);
    if (!fade) return;
    fade.image.destroy();
    this.fades.delete(id);
  }

  /**
   * A budget-friendly prop shadow: two translucent ellipses drawn into the
   * shared decal layer, so all props together still cost one draw call.
   */  private drawPropShadow(
    prop: { x: number; y: number; key: VisualKey; angle: number; scale?: number },
    view: ViewTransform,
  ): void {
    const size = VISUALS[prop.key].size;
    const scale = prop.scale ?? 1;
    const palm = isPalmKey(prop.key);
    // Barrels, bins and palms are symmetric; the roadblocks are long and can be
    // placed across either axis, so their shadow has to follow the sprite angle.
    const alongX = Math.abs(Math.cos(prop.angle)) > 0.5;
    const baseWidth = palm ? 1.7 : size.w * 0.85;
    const baseDepth = palm ? 1.1 : size.d * 0.8;
    const width = (alongX ? baseWidth : baseDepth) * scale;
    const depth = (alongX ? baseDepth : baseWidth) * scale;
    const point = project(view, prop.x + 0.18, prop.y + 0.3);
    const shadow = this.shadows;

    // Four stacked ellipses feather the rim without a texture or extra draws.
    for (let layer = 3; layer >= 0; layer--) {
      const t = layer / 3;
      const grow = 0.75 * t;
      const alpha = 0.035 + (1 - t) * 0.03;
      shadow.fillStyle(0x0a0714, alpha);
      shadow.fillEllipse(
        point.x,
        point.y,
        (width + grow) * view.zoom,
        (depth + grow * 0.7) * view.zoom,
      );
    }
  }

  /**
   * Lamp and traffic-light pools share one baked radial texture. They are
   * additive images, so all visible pools batch into one draw call.
   */
  private drawPropLight(
    prop: { id: number; x: number; y: number; key: VisualKey },
    view: ViewTransform,
  ): void {
    let tint: number;
    let diameter: number;
    let alpha: number;

    if (prop.key === 'prp.light.a') {
      tint = 0xffd9a0;
      diameter = 10;
      alpha = 0.6;
    } else if (prop.key === 'prp.trafficlight.a') {
      tint = 0xff5a3c;
      diameter = 5.4;
      alpha = 0.45;
    } else {
      return;
    }

    let light = this.propLights.get(prop.id);
    if (!light) {
      light = createLightPool(this.scene, tint);
      this.propLights.set(prop.id, light);
    }
    const point = project(view, prop.x, prop.y);
    syncLightPool(light, point, view.zoom, diameter, alpha * this.lightFactor);
  }

  private drawGround(
    city: City,
    view: ViewTransform,
    width: number,
    height: number,
    visible: { left: number; right: number; top: number; bottom: number },
    time: number,
  ): void {
    const g = this.ground;
    g.clear();

    g.fillStyle(COLORS.void, 1);
    g.fillRect(0, 0, width, height);

    const pad = 56;
    const left = Math.max(-320, visible.left - pad);
    const right = Math.min(city.size + 320, visible.right + pad);
    const top = Math.max(-320, visible.top - pad);
    const bottom = Math.min(city.size + 320, visible.bottom + pad);

    // The whole land mass is lawn; blocks, sidewalks and roads are laid on it,
    // so no camera position can expose the void behind the city.
    const landBottom = Math.min(city.beachY, bottom);
    if (landBottom > top) {
      const rect = screenRect(view, left, top, right, landBottom);
      g.fillStyle(COLORS.forest, 1);
      g.fillRect(rect.x, rect.y, rect.w, rect.h);
      this.tileSurface(
        'gnd.grass',
        view,
        left,
        top,
        right,
        landBottom,
        this.groundTint.grass,
        SURFACE_DEPTH.grass,
      );
    }

    const sandTop = Math.max(city.beachY, top);
    const sandBottom = Math.min(city.waterY, bottom);
    if (sandBottom > sandTop) {
      const rect = screenRect(view, left, sandTop, right, sandBottom);
      g.fillStyle(COLORS.sand, 1);
      g.fillRect(rect.x, rect.y, rect.w, rect.h);
      this.tileSurface(
        'gnd.sand',
        view,
        left,
        sandTop,
        right,
        sandBottom,
        this.groundTint.sand,
        SURFACE_DEPTH.sand,
      );
    }

    const waterTop = Math.max(city.waterY, top);
    if (bottom > waterTop) {
      const rect = screenRect(view, left, waterTop, right, bottom);
      g.fillStyle(COLORS.water, 1);
      g.fillRect(rect.x, rect.y, rect.w, rect.h);
      // Slow drift sells the ocean without an animated atlas.
      this.tileSurface(
        'gnd.water',
        view,
        left,
        waterTop,
        right,
        bottom,
        this.groundTint.water,
        SURFACE_DEPTH.water,
        time * 11,
        time * 4,
      );

      const deepTop = Math.max(city.waterY + 46, top);
      if (bottom > deepTop) {
        const deep = screenRect(view, left, deepTop, right, bottom);
        this.markings.fillStyle(COLORS.waterDeep, 0.2);
        this.markings.fillRect(deep.x, deep.y, deep.w, deep.h);
      }

      const wetTop = Math.max(city.waterY - 3.4, top);
      if (city.waterY - 1.3 > wetTop) {
        const wet = screenRect(view, left, wetTop, right, Math.min(city.waterY - 1.3, bottom));
        this.markings.fillStyle(0x6f563e, 0.24);
        this.markings.fillRect(wet.x, wet.y, wet.w, wet.h);
      }
    }

    // Grass spills onto the sand with a wavy, ragged edge.
    if (city.beachY + 2 > top && city.beachY - 2 < bottom) {
      this.tileSurface(
        'gnd.beachEdge',
        view,
        left,
        city.beachY - 2,
        right,
        city.beachY + 2,
        this.groundTint.grass,
        SURFACE_DEPTH.edge,
        0,
        0,
        true,
        false,
      );
    }

    // Surf rolls over the waterline; the strip drifts with the tide.
    if (city.waterY + 0.8 > top && city.waterY - 1.2 < bottom) {
      this.tileSurface(
        'gnd.foam',
        view,
        left,
        city.waterY - 1.2,
        right,
        city.waterY + 0.8,
        0xffffff,
        SURFACE_DEPTH.foam,
        time * 9,
        0,
        true,
        false,
      );
    }

    for (const block of city.blocks) {
      if (
        !intersects(
          visible,
          block.x - SIDEWALK,
          block.y - SIDEWALK,
          block.x + block.w + SIDEWALK,
          block.y + block.h + SIDEWALK,
        )
      ) {
        continue;
      }

      const palette = districtDef(block.district).palette;
      const outer = screenRect(
        view,
        block.x - SIDEWALK,
        block.y - SIDEWALK,
        block.x + block.w + SIDEWALK,
        block.y + block.h + SIDEWALK,
      );
      const tiled = this.tileSurface(
        'gnd.sidewalk',
        view,
        block.x - SIDEWALK,
        block.y - SIDEWALK,
        block.x + block.w + SIDEWALK,
        block.y + block.h + SIDEWALK,
        this.groundTint.sidewalk,
        SURFACE_DEPTH.sidewalk,
      );
      if (!tiled) {
        // Fallback goes above the lawn; the base graphics sits under it.
        this.markings.fillStyle(palette.sidewalk, 1);
        this.markings.fillRect(outer.x, outer.y, outer.w, outer.h);
      }
    }

    const roadTop = Math.max(-20, visible.top - 12);
    const roadBottom = Math.min(city.beachY, visible.bottom + 12);

    for (const road of city.roadsV) {
      if (roadBottom <= roadTop) break;
      const x0 = road.pos - road.width / 2;
      const x1 = road.pos + road.width / 2;
      if (!intersects(visible, x0, 0, x1, city.beachY)) continue;
      const rect = screenRect(view, x0, roadTop, x1, roadBottom);
      const tiled = this.tileSurface(
        'gnd.road.asphalt',
        view,
        x0,
        roadTop,
        x1,
        roadBottom,
        this.groundTint.road,
        SURFACE_DEPTH.road,
      );
      if (!tiled) {
        this.markings.fillStyle(road.major ? COLORS.asphaltMajor : COLORS.asphalt, 1);
        this.markings.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
    }

    const roadLeft = Math.max(-20, visible.left - 12);
    const roadRight = Math.min(city.size + 20, visible.right + 12);

    for (const road of city.roadsH) {
      if (roadRight <= roadLeft) break;
      const y0 = road.pos - road.width / 2;
      const y1 = road.pos + road.width / 2;
      if (!intersects(visible, -20, y0, city.size + 20, y1)) continue;
      const rect = screenRect(view, roadLeft, y0, roadRight, y1);
      const tiled = this.tileSurface(
        'gnd.road.asphalt',
        view,
        roadLeft,
        y0,
        roadRight,
        y1,
        this.groundTint.road,
        SURFACE_DEPTH.road,
      );
      if (!tiled) {
        this.markings.fillStyle(road.major ? COLORS.asphaltMajor : COLORS.asphalt, 1);
        this.markings.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
    }

    this.drawRoadVerges(city, view, visible);
  }

  /**
   * A curb-plus-lawn verge along road edges that have no pavement ring: the
   * map borders, dead-end stretches and the wide margins. Segments are cut at
   * intersections so the verge never paints over a crossing road.
   */
  private drawRoadVerges(
    city: City,
    view: ViewTransform,
    visible: { left: number; right: number; top: number; bottom: number },
  ): void {
    const tint = this.groundTint.grass;
    const depth = SURFACE_DEPTH.verge;
    const top = Math.max(-20, visible.top - 12);
    const bottom = Math.min(city.beachY, visible.bottom + 12);
    const left = Math.max(-20, visible.left - 12);
    const right = Math.min(city.size + 20, visible.right + 12);

    const hBands = city.roadsH.map((road) => [road.pos - road.width / 2, road.pos + road.width / 2] as const);
    const vBands = city.roadsV.map((road) => [road.pos - road.width / 2, road.pos + road.width / 2] as const);

    for (const road of city.roadsV) {
      const x0 = road.pos - road.width / 2;
      const x1 = road.pos + road.width / 2;
      if (x1 + 2 < visible.left || x0 - 2 > visible.right) continue;

      for (const [a, b] of gapsBetween(hBands, top, bottom)) {
        if (!intersects(visible, x0 - 2, a, x1 + 2, b)) continue;
        if (!this.hasAdjacentBlock(city, 'v', x0, -1, a, b)) {
          this.tileSurface('gnd.roadVerge.w', view, x0 - 2, a, x0, b, tint, depth, 0, 0, false, true);
        }
        if (!this.hasAdjacentBlock(city, 'v', x1, 1, a, b)) {
          this.tileSurface('gnd.roadVerge.e', view, x1, a, x1 + 2, b, tint, depth, 0, 0, false, true);
        }
      }
    }

    for (const road of city.roadsH) {
      const y0 = road.pos - road.width / 2;
      const y1 = road.pos + road.width / 2;
      if (y1 + 2 < visible.top || y0 - 2 > visible.bottom) continue;

      for (const [a, b] of gapsBetween(vBands, left, right)) {
        if (!intersects(visible, a, y0 - 2, b, y1 + 2)) continue;
        if (!this.hasAdjacentBlock(city, 'h', y0, -1, a, b)) {
          this.tileSurface('gnd.roadVerge.n', view, a, y0 - 2, b, y0, tint, depth, 0, 0, true, false);
        }
        if (!this.hasAdjacentBlock(city, 'h', y1, 1, a, b)) {
          this.tileSurface('gnd.roadVerge.s', view, a, y1, b, y1 + 2, tint, depth, 0, 0, true, false);
        }
      }
    }
  }

  /**
   * True when a block's pavement ring already covers this road edge, so the
   * verge would be hidden (or would double the curb).
   */
  private hasAdjacentBlock(
    city: City,
    axis: 'v' | 'h',
    edge: number,
    side: -1 | 1,
    a: number,
    b: number,
  ): boolean {
    for (const block of city.blocks) {
      if (axis === 'v') {
        const blockEdge = side < 0 ? block.x + block.w + SIDEWALK : block.x - SIDEWALK;
        if (Math.abs(blockEdge - edge) > 0.75) continue;
        if (block.y + block.h + SIDEWALK < a || block.y - SIDEWALK > b) continue;
      } else {
        const blockEdge = side < 0 ? block.y + block.h + SIDEWALK : block.y - SIDEWALK;
        if (Math.abs(blockEdge - edge) > 0.75) continue;
        if (block.x + block.w + SIDEWALK < a || block.x - SIDEWALK > b) continue;
      }
      return true;
    }
    return false;
  }

  /** Block interiors go above the pavement tiles so the ring stays visible. */
  private drawBlockInteriors(
    city: City,
    view: ViewTransform,
    visible: { left: number; right: number; top: number; bottom: number },
  ): void {
    const g = this.markings;
    for (const block of city.blocks) {
      if (
        !intersects(
          visible,
          block.x - SIDEWALK,
          block.y - SIDEWALK,
          block.x + block.w + SIDEWALK,
          block.y + block.h + SIDEWALK,
        )
      ) {
        continue;
      }

      const palette = districtDef(block.district).palette;
      const inner = screenRect(view, block.x, block.y, block.x + block.w, block.y + block.h);
      const key = block.kind === 'park' ? 'gnd.grass' : 'gnd.plaza';
      const tint = block.kind === 'park' ? this.groundTint.grass : this.groundTint.plaza;
      const tiled = this.tileSurface(
        key,
        view,
        block.x,
        block.y,
        block.x + block.w,
        block.y + block.h,
        tint,
        SURFACE_DEPTH.block,
      );
      if (!tiled) {
        g.fillStyle(block.kind === 'park' ? palette.park : palette.plaza, 1);
        g.fillRect(inner.x, inner.y, inner.w, inner.h);
      }
      g.lineStyle(1, 0x000000, 0.22);
      g.strokeRect(inner.x, inner.y, inner.w, inner.h);
    }
  }

  /**
   * Draws one tiled ground surface in world space. Returns false when the real
   * texture is unavailable, so callers keep their flat-colour fallback.
   */
  private tileSurface(
    key: VisualKey,
    view: ViewTransform,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    tint = 0xffffff,
    depth = LAYER.ground + 10,
    scrollX = 0,
    scrollY = 0,
    anchorX = true,
    anchorY = true,
  ): boolean {
    const def = VISUALS[key];
    const real = 'real' in def ? def.real : undefined;
    if (!real || !this.scene.textures.exists(real.atlas)) return false;
    const frameName =
      'frame' in real && typeof real.frame === 'string' ? real.frame : undefined;

    const frame = this.scene.textures.getFrame(real.atlas, frameName ?? '__BASE');
    if (!frame || frame.width === 0 || frame.height === 0) return false;

    const rect = screenRect(view, x0, y0, x1, y1);
    if (rect.w <= 0 || rect.h <= 0) return false;

    const pxPerMeter = frame.width / def.size.w;
    let sprite = this.surfaces.get(real.atlas)?.find((candidate) => !this.usedSurfaces.has(candidate));
    if (!sprite) {
      sprite = this.scene.add
        .tileSprite(rect.x, rect.y, rect.w, rect.h, real.atlas, frameName)
        .setOrigin(0, 0)
        .setDepth(depth);
      const pool = this.surfaces.get(real.atlas) ?? [];
      pool.push(sprite);
      this.surfaces.set(real.atlas, pool);
    }

    sprite
      .setPosition(rect.x, rect.y)
      .setSize(rect.w, rect.h)
      .setDepth(depth)
      .setTileScale(view.zoom / pxPerMeter, view.zoom / pxPerMeter)
      .setTilePosition(
        (anchorX ? x0 * pxPerMeter : 0) + scrollX,
        (anchorY ? y0 * pxPerMeter : 0) + scrollY,
      )
      .setTint(tint)
      .setVisible(true);
    this.usedSurfaces.add(sprite);
    return true;
  }

  private hideUnusedSurfaces(): void {
    for (const pool of this.surfaces.values()) {
      for (const sprite of pool) {
        if (!this.usedSurfaces.has(sprite)) sprite.setVisible(false);
      }
    }
  }

  private drawCrosswalks(
    city: City,
    view: ViewTransform,
    visible: { left: number; right: number; top: number; bottom: number },
  ): void {
    const g = this.markings;
    const STRIPE = 0.9;
    const STEP = 1.9;

    for (const rv of city.roadsV) {
      if (!rv.major) continue;
      if (rv.pos + rv.width / 2 < visible.left || rv.pos - rv.width / 2 > visible.right) continue;

      for (const rh of city.roadsH) {
        if (!rh.major) continue;
        if (rh.pos + rh.width / 2 < visible.top || rh.pos - rh.width / 2 > visible.bottom) continue;

        g.fillStyle(COLORS.crosswalk, 0.55);

        const x0 = rv.pos - rv.width / 2 + 0.9;
        const x1 = rv.pos + rv.width / 2 - 0.9;
        const y0 = rh.pos - rh.width / 2;
        const y1 = rh.pos + rh.width / 2;

        // North and south approaches of the vertical road.
        for (let x = x0; x + STRIPE <= x1; x += STEP) {
          this.stripe(view, x, y0 - 4.4, x + STRIPE, y0 - 1.4);
          this.stripe(view, x, y1 + 1.4, x + STRIPE, y1 + 4.4);
        }

        // West and east approaches of the horizontal road.
        for (let y = y0 + 0.9; y + STRIPE <= y1 - 0.9; y += STEP) {
          this.stripe(view, x0 - 4.4, y, x0 - 1.4, y + STRIPE);
          this.stripe(view, rv.pos + rv.width / 2 + 1.4, y, rv.pos + rv.width / 2 + 4.4, y + STRIPE);
        }
      }
    }
  }

  private stripe(view: ViewTransform, x0: number, y0: number, x1: number, y1: number): void {
    const rect = screenRect(view, x0, y0, x1, y1);
    this.markings.fillRect(rect.x, rect.y, rect.w, rect.h);
  }

  private drawMarkings(
    city: City,
    view: ViewTransform,
    visible: { left: number; right: number; top: number; bottom: number },
  ): void {
    const g = this.markings;

    const top = Math.max(0, visible.top);
    const bottom = Math.min(city.beachY, visible.bottom);

    for (const road of city.roadsV) {
      if (road.pos + road.width / 2 < visible.left || road.pos - road.width / 2 > visible.right) continue;

      if (road.major) {
        g.lineStyle(2, COLORS.marking, 0.72);
        for (const offset of [-0.55, 0.55]) {
          const a = project(view, road.pos + offset, top);
          const b = project(view, road.pos + offset, bottom);
          g.lineBetween(a.x, a.y, b.x, b.y);
        }
        g.lineStyle(2, COLORS.marking, 0.42);
        for (const offset of [-road.width / 4, road.width / 4]) {
          // Dashes are anchored to world-space steps; using `top` directly made
          // them crawl with the camera.
          for (let y = Math.floor(top / 11) * 11; y < bottom; y += 11) {
            const a = project(view, road.pos + offset, y);
            const b = project(view, road.pos + offset, Math.min(y + 4, bottom));
            g.lineBetween(a.x, a.y, b.x, b.y);
          }
        }
      } else {
        g.lineStyle(2, COLORS.marking, 0.5);
        for (let y = Math.floor(top / 10) * 10; y < bottom; y += 10) {
          const a = project(view, road.pos, y);
          const b = project(view, road.pos, Math.min(y + 4, bottom));
          g.lineBetween(a.x, a.y, b.x, b.y);
        }
      }
    }

    const left = Math.max(0, visible.left);
    const right = Math.min(city.size, visible.right);

    for (const road of city.roadsH) {
      if (road.pos + road.width / 2 < visible.top || road.pos - road.width / 2 > visible.bottom) continue;

      if (road.major) {
        g.lineStyle(2, COLORS.marking, 0.72);
        for (const offset of [-0.55, 0.55]) {
          const a = project(view, left, road.pos + offset);
          const b = project(view, right, road.pos + offset);
          g.lineBetween(a.x, a.y, b.x, b.y);
        }
        g.lineStyle(2, COLORS.marking, 0.42);
        for (const offset of [-road.width / 4, road.width / 4]) {
          for (let x = Math.floor(left / 11) * 11; x < right; x += 11) {
            const a = project(view, x, road.pos + offset);
            const b = project(view, Math.min(x + 4, right), road.pos + offset);
            g.lineBetween(a.x, a.y, b.x, b.y);
          }
        }
      } else {
        g.lineStyle(2, COLORS.marking, 0.5);
        for (let x = Math.floor(left / 10) * 10; x < right; x += 10) {
          const a = project(view, x, road.pos);
          const b = project(view, Math.min(x + 4, right), road.pos);
          g.lineBetween(a.x, a.y, b.x, b.y);
        }
      }
    }
  }
}
