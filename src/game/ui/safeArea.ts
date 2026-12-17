export interface SafeArea {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const EMPTY_SAFE_AREA: SafeArea = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * Debug/simulation override for the CSS safe area:
 * `?safe=top,right,bottom,left` in CSS px, or one value for all sides.
 */
export function parseSafeAreaOverride(value: string | null): SafeArea | null {
  if (!value) return null;
  const parts = value
    .split(',')
    .map((part) => Number.parseFloat(part.trim()))
    .filter((part) => Number.isFinite(part));

  if (parts.length === 0 || parts.some((part) => part < 0)) return null;
  if (parts.length === 1) {
    const all = parts[0]!;
    return { top: all, right: all, bottom: all, left: all };
  }
  const [top = 0, right = 0, bottom = 0, left = 0] = parts;
  return { top, right, bottom, left };
}

/**
 * Reads `env(safe-area-inset-*)` through a hidden probe element. The values are
 * CSS pixels; the caller scales them into the backbuffer.
 */
export function readSafeArea(): SafeArea {
  if (typeof document === 'undefined' || !document.body) return { ...EMPTY_SAFE_AREA };

  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
  document.body.appendChild(probe);

  const style = getComputedStyle(probe);
  const read = (value: string): number => Number.parseFloat(value) || 0;
  const area: SafeArea = {
    top: read(style.paddingTop),
    right: read(style.paddingRight),
    bottom: read(style.paddingBottom),
    left: read(style.paddingLeft),
  };
  probe.remove();
  return area;
}
