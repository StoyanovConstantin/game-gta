import { clamp } from '../../core/math';

/**
 * UI scale for large windows and high-DPI screens. The world camera has its
 * own meters-based zoom; HUD typography needs a separate factor or it turns
 * into 10 px text on a 4K monitor.
 *
 * Short landscape phones get a mild 0.9 floor so buttons stay close to the
 * 44 px touch minimum instead of shrinking to 0.54.
 */
export function uiScale(width: number, height: number): number {
  const raw = Math.min(width / 1280, height / 720);
  const floor = height < 560 ? 0.9 : 1;
  return clamp(raw, floor, 2);
}
