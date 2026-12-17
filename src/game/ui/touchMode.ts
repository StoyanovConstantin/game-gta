/**
 * Touch HUD resolution: `?touch=1|0` wins for testing, otherwise the primary
 * pointer type decides. There is no manual preference in Settings anymore;
 * a touchscreen laptop with a mouse still keeps the keyboard HUD.
 */
export function resolveTouchMode(override: string | null, coarsePointer: boolean): boolean {
  if (override === '1') return true;
  if (override === '0') return false;
  return coarsePointer;
}

/** Detects a primary touch pointer without assuming a browser environment. */
export function hasCoarsePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  const match = (query: string): boolean => {
    try {
      return window.matchMedia(query).matches;
    } catch {
      return false;
    }
  };
  return (
    match('(pointer: coarse)') ||
    (match('(hover: none)') && (navigator.maxTouchPoints ?? 0) > 0)
  );
}
