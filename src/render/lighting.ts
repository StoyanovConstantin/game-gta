import Phaser from 'phaser';
import type { LightingGrade } from '../content/daylight';

export type LightingQuality = 'low' | 'high';

/**
 * Screen-space lighting for the gameplay camera: a LUT-like colour grade, a
 * soft lens vignette and a little bloom on high quality. The rig is created
 * once and its grade is updated as the world clock moves, so day/night costs
 * no extra render targets.
 */
export class LightingRig {
  private gradeFx: Phaser.FX.ColorMatrix | null = null;
  private vignetteFx: Phaser.FX.Vignette | null = null;
  private lastGrade: LightingGrade | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private quality: LightingQuality,
    private enabled = true,
  ) {
    this.rebuild();
  }

  setQuality(quality: LightingQuality): void {
    if (quality === this.quality) return;
    this.quality = quality;
    this.rebuild();
  }

  setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    this.rebuild();
  }

  update(grade: LightingGrade): void {
    this.lastGrade = grade;
    this.apply();
  }

  destroy(): void {
    // The camera manager is torn down before the scene shutdown event, so the
    // main camera (and its postFX list) can already be gone here.
    try {
      this.scene.cameras?.main?.postFX?.clear();
    } catch {
      // Nothing left to clean up.
    }
    this.gradeFx = null;
    this.vignetteFx = null;
    this.lastGrade = null;
  }

  private rebuild(): void {
    const fx = this.scene.cameras.main.postFX;
    fx.clear();
    this.gradeFx = null;
    this.vignetteFx = null;

    if (!this.enabled || this.scene.game.renderer.type !== Phaser.WEBGL) return;

    this.gradeFx = fx.addColorMatrix();
    this.vignetteFx = fx.addVignette(0.5, 0.5, 0.78, 0.16);
    this.apply();
  }

  private apply(): void {
    const grade = this.lastGrade;
    if (!grade || !this.gradeFx) return;

    this.gradeFx
      .reset()
      .brightness(grade.brightness)
      .contrast(grade.contrast, true)
      .saturate(grade.saturation, true)
      .hue(grade.hue, true);

    if (this.vignetteFx) {
      this.vignetteFx.strength = grade.vignette * (this.quality === 'high' ? 1 : 0.75);
    }
  }
}
