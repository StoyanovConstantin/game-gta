import Phaser from 'phaser';

export interface ViewportSize {
  width: number;
  height: number;
}

/**
 * Current size of the element the canvas fills.
 *
 * `ScaleManager.parentSize` is only refreshed on the next game step, so right
 * after a window/iframe resize it still holds the previous size. Measuring the
 * DOM here keeps the backbuffer and the CSS size in sync, which is what stops
 * the world (and the cars) from stretching to a different aspect ratio.
 */
export function measureViewport(game: Phaser.Game): ViewportSize | null {
  const manager = game.scale;
  if (!manager) return null;

  manager.getParentBounds();
  const parent = manager.parentSize;
  if (parent.width > 0 && parent.height > 0) {
    return { width: parent.width, height: parent.height };
  }

  // Phaser can lose the parent when the game is mounted late (Yandex iframe).
  const element = manager.canvas?.parentElement;
  const rect = element?.getBoundingClientRect();
  if (rect && rect.width > 0 && rect.height > 0) {
    return { width: rect.width, height: rect.height };
  }
  return null;
}

/**
 * Dynamic resolution for the game scene only.
 *
 * Phaser's RESIZE mode always makes the canvas equal to the parent, so for a
 * non-1 scale we switch to NONE and manage the backbuffer ourselves:
 *   - canvas pixels = viewport × scale (same aspect as the viewport),
 *   - CSS size = viewport in explicit pixels,
 *   - game/camera size = backbuffer, so the visible world slice stays the same.
 * Menus stay native: the game scene restores RESIZE on shutdown.
 */
export function applyRenderScale(game: Phaser.Game, scale: number): void {
  const manager = game.scale;
  if (!manager) return;

  const viewport = measureViewport(game);
  if (!viewport) return;

  if (Math.abs(scale - 1) < 0.02) {
    if (manager.scaleMode !== Phaser.Scale.RESIZE) {
      manager.scaleMode = Phaser.Scale.RESIZE;
      manager.zoom = 1;
      manager.refresh();
    }
    manager.canvas.style.width = '';
    manager.canvas.style.height = '';
    manager.canvas.style.marginLeft = '';
    manager.canvas.style.marginTop = '';
    return;
  }

  manager.scaleMode = Phaser.Scale.NONE;
  manager.zoom = 1 / scale;
  manager.resize(
    Math.max(320, Math.round(viewport.width * scale)),
    Math.max(180, Math.round(viewport.height * scale)),
  );

  // Explicit pixels instead of 100%: if a resize slips through before the
  // next reapply, a stale canvas leaves a gap rather than a stretched image.
  manager.canvas.style.width = `${viewport.width}px`;
  manager.canvas.style.height = `${viewport.height}px`;
  manager.canvas.style.marginLeft = '0px';
  manager.canvas.style.marginTop = '0px';
}
