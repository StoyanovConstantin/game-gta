import { DEG } from '../core/math';

/** Camera pitch above the ground plane. All assets are pre-rendered at this angle. */
export const PITCH = 70 * DEG;
export const SIN_PITCH = Math.sin(PITCH);
export const COS_PITCH = Math.cos(PITCH);

/**
 * Vertical world-meter -> screen-meter factor for height (z).
 * cot(pitch) ≈ 0.3640 at 70°.
 */
export const HEIGHT_K = COS_PITCH / SIN_PITCH;

/**
 * Pre-rendered sprites are made with a real pitched camera, which compresses
 * the ground depth by sin(pitch). Drawing them stretched by 1/sin(pitch) makes
 * their footprint match the top-down map; after that the height offset equals
 * exactly h * HEIGHT_K, so the projection stays consistent.
 */
export const SPRITE_Y_STRETCH = 1 / SIN_PITCH;

export interface ViewTransform {
  /** Camera center in world meters. */
  x: number;
  y: number;
  /** Pixels per world meter. */
  zoom: number;
  /** Screen-space anchor (usually the viewport center, plus shake). */
  cx: number;
  cy: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export function project(view: ViewTransform, x: number, y: number, z = 0): ScreenPoint {
  return {
    x: (x - view.x) * view.zoom + view.cx,
    y: (y - view.y) * view.zoom - z * view.zoom * HEIGHT_K + view.cy,
  };
}

export function screenToWorld(view: ViewTransform, sx: number, sy: number, z = 0): { x: number; y: number } {
  return {
    x: (sx - view.cx) / view.zoom + view.x,
    y: (sy - view.cy + z * view.zoom * HEIGHT_K) / view.zoom + view.y,
  };
}

export function visibleWorldRect(
  view: ViewTransform,
  width: number,
  height: number,
): { left: number; right: number; top: number; bottom: number } {
  const halfW = width / (2 * view.zoom);
  const halfH = height / (2 * view.zoom);
  return {
    left: view.x - halfW,
    right: view.x + halfW,
    top: view.y - halfH,
    bottom: view.y + halfH,
  };
}
