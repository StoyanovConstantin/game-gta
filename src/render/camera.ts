import { CAMERA_TUNING, WORLD } from '../content/balance';
import { clamp, damp, lerp } from '../core/math';
import type { ViewTransform } from './projection';

const SHAKE_DURATION = CAMERA_TUNING.shakeDuration;

/**
 * Follow camera. Zoom adapts to viewport height so the player always sees
 * roughly the same slice of the world: ~42 m at rest, ~33 m at top speed.
 */
export class GameCamera {
  x = 0;
  y = 0;
  zoom: number = CAMERA_TUNING.maxZoom;

  private shakeTime = 0;
  private shakeAmplitude = 0;
  private offsetX = 0;
  private offsetY = 0;

  snapTo(x: number, y: number): void {
    this.x = x;
    this.y = y;
  }

  update(
    dt: number,
    targetX: number,
    targetY: number,
    vx: number,
    vy: number,
    speedRatio: number,
    viewportHeight: number,
  ): void {
    const lookX = targetX + vx * CAMERA_TUNING.lookaheadSeconds;
    const lookY = targetY + vy * CAMERA_TUNING.lookaheadSeconds;

    this.x = damp(this.x, lookX, CAMERA_TUNING.followLambda, dt);
    this.y = damp(this.y, lookY, CAMERA_TUNING.followLambda, dt);

    const baseZoom = clamp(
      viewportHeight / CAMERA_TUNING.viewportHeightMeters,
      CAMERA_TUNING.minZoom,
      CAMERA_TUNING.maxZoom,
    );
    const targetZoom = baseZoom * lerp(1, CAMERA_TUNING.speedZoomFactor, clamp(speedRatio, 0, 1));
    this.zoom = damp(this.zoom, targetZoom, CAMERA_TUNING.zoomLambda, dt);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const falloff = this.shakeTime / SHAKE_DURATION;
      this.offsetX = (Math.random() * 2 - 1) * this.shakeAmplitude * falloff;
      this.offsetY = (Math.random() * 2 - 1) * this.shakeAmplitude * falloff;
    } else {
      this.offsetX = 0;
      this.offsetY = 0;
    }
  }

  shake(amplitude = 8): void {
    if (amplitude <= this.shakeAmplitude && this.shakeTime > 0) return;
    this.shakeAmplitude = amplitude;
    this.shakeTime = SHAKE_DURATION;
  }

  view(width: number, height: number): ViewTransform {
    const halfW = width / (2 * this.zoom);
    const halfH = height / (2 * this.zoom);
    const world = WORLD.size;

    const x = world > halfW * 2 ? clamp(this.x, halfW, world - halfW) : world / 2;
    const y = world > halfH * 2 ? clamp(this.y, halfH, world - halfH) : world / 2;

    return {
      x,
      y,
      zoom: this.zoom,
      cx: width / 2 + this.offsetX,
      cy: height / 2 + this.offsetY,
    };
  }
}
