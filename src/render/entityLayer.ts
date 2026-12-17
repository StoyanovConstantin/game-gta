import Phaser from 'phaser';
import type { VisualKey } from '../content/visuals';
import { depthFor } from './depth';
import { createFxGlow, syncFxGlow } from './glow';
import { createHeadlights, syncHeadlights } from './lights';
import { project, type ViewTransform } from './projection';
import { createCarShadow, syncCarShadow } from './shadow';
import { type Direction8, type VisualProvider, type VisualVariant } from './visuals';

export interface EntityRenderState {
  x: number;
  y: number;
  z?: number;
  angle?: number;
}

/**
 * Owns Phaser images for simulated entities. One sprite per id, sorted by the
 * world Y of its base (painter's algorithm).
 */
export class EntityLayer {
  private readonly sprites = new Map<string, Phaser.GameObjects.Image>();
  private readonly shadows = new Map<string, Phaser.GameObjects.Image>();
  private readonly glows = new Map<string, Phaser.GameObjects.Graphics>();
  private readonly glowKeys = new Map<string, VisualKey>();
  private readonly headlights = new Map<string, Phaser.GameObjects.Image>();
  private readonly present = new Set<string>();
  private shadowsEnabled = true;
  private lightFactor = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly visuals: VisualProvider,
  ) {}

  get count(): number {
    return this.sprites.size;
  }

  /** Low quality skips the per-car ground shadows. */
  setShadowsEnabled(enabled: boolean): void {
    this.shadowsEnabled = enabled;
    if (!enabled) {
      for (const shadow of this.shadows.values()) shadow.setVisible(false);
    }
  }

  /** 0 = daytime, 1 = full night; drives the headlight beams. */
  setLights(factor: number): void {
    this.lightFactor = factor;
    if (factor <= 0.02) {
      for (const light of this.headlights.values()) light.setVisible(false);
    }
  }

  /** Call at the start of a render frame; `endFrame` hides unvisited sprites. */
  beginFrame(): void {
    this.present.clear();
  }

  endFrame(): void {
    for (const [id, sprite] of this.sprites) {
      if (!this.present.has(id)) sprite.setVisible(false);
    }
    for (const [id, shadow] of this.shadows) {
      if (!this.present.has(id)) shadow.setVisible(false);
    }
    for (const [id, glow] of this.glows) {
      if (!this.present.has(id)) glow.setVisible(false);
    }
    for (const [id, light] of this.headlights) {
      if (!this.present.has(id)) light.setVisible(false);
    }
  }

  sync(
    id: string,
    key: VisualKey,
    entity: EntityRenderState,
    view: ViewTransform,
    dir?: Direction8,
    variant: VisualVariant = 'night',
  ): void {
    const visual = this.visuals.view(key, dir, variant);
    let sprite = this.sprites.get(id);
    const wantedFrame = visual.frame ?? '__BASE';

    if (!sprite) {
      sprite = this.scene.add.image(0, 0, visual.texture, visual.frame);
      sprite.setOrigin(visual.originX, visual.originY);
      this.sprites.set(id, sprite);
    } else if (sprite.texture.key !== visual.texture || sprite.frame.name !== wantedFrame) {
      sprite.setTexture(visual.texture, visual.frame);
      sprite.setOrigin(visual.originX, visual.originY);
    }

    const point = project(view, entity.x, entity.y, entity.z ?? 0);
    sprite.setPosition(point.x, point.y);
    sprite.setDisplaySize(visual.width * view.zoom, visual.height * view.zoom);
    sprite.setRotation((entity.angle ?? 0) + (visual.rotationOffset ?? 0));
    sprite.setDepth(depthFor(entity.y));
    sprite.setVisible(true);
    this.present.add(id);

    // Cars get a soft blurred contact shadow on the ground.
    if (this.shadowsEnabled && key.startsWith('veh.')) {
      let shadow = this.shadows.get(id);
      if (!shadow) {
        shadow = createCarShadow(this.scene);
        this.shadows.set(id, shadow);
      }
      syncCarShadow(shadow, point, view, visual.width, visual.height, sprite.rotation);
    } else {
      this.shadows.get(id)?.setVisible(false);
    }

    // Headlights are baked into one additive quad that points east in the
    // texture, so it can rotate directly with the car.
    if (this.lightFactor > 0.02 && key.startsWith('veh.')) {
      const angle = entity.angle ?? 0;
      const carLength = Math.max(visual.width, visual.height);
      const carWidth = Math.min(visual.width, visual.height);
      const ahead = carLength * 1.375;
      const beamPoint = project(
        view,
        entity.x + Math.cos(angle) * ahead,
        entity.y + Math.sin(angle) * ahead,
        entity.z ?? 0,
      );
      let light = this.headlights.get(id);
      if (!light) {
        light = createHeadlights(this.scene);
        this.headlights.set(id, light);
      }
      syncHeadlights(light, beamPoint, view.zoom, carLength, carWidth, angle, 0.9 * this.lightFactor);
    } else {
      this.headlights.get(id)?.setVisible(false);
    }

    // Pickups and the package get a soft additive halo.
    if (key.startsWith('fx.')) {
      let glow = this.glows.get(id);
      if (glow && this.glowKeys.get(id) !== key) {
        glow.destroy();
        glow = undefined;
        this.glows.delete(id);
      }
      if (!glow) {
        glow = createFxGlow(this.scene, key);
        this.glows.set(id, glow);
        this.glowKeys.set(id, key);
      }

      const pulse = 0.5 + 0.5 * Math.sin(this.scene.time.now * 0.004 + entity.x * 0.13);
      const size = Math.max(visual.width, visual.height) * 1.5;
      syncFxGlow(glow, point, view.zoom, size, pulse, depthFor(entity.y) - 0.01);
    } else {
      this.glows.get(id)?.setVisible(false);
    }
  }

  remove(id: string): void {
    this.sprites.get(id)?.destroy();
    this.sprites.delete(id);
    this.shadows.get(id)?.destroy();
    this.shadows.delete(id);
    this.glows.get(id)?.destroy();
    this.glows.delete(id);
    this.glowKeys.delete(id);
    this.headlights.get(id)?.destroy();
    this.headlights.delete(id);
  }

  clear(): void {
    for (const sprite of this.sprites.values()) sprite.destroy();
    this.sprites.clear();
    for (const shadow of this.shadows.values()) shadow.destroy();
    this.shadows.clear();
    for (const glow of this.glows.values()) glow.destroy();
    this.glows.clear();
    this.glowKeys.clear();
    for (const light of this.headlights.values()) light.destroy();
    this.headlights.clear();
  }
}
