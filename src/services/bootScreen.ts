/**
 * The DOM loader lives outside the canvas so the player sees something while
 * the SDK initializes. It must be gone before LoadingAPI.ready() is called.
 */
export function hideBootScreen(): void {
  const loader = document.getElementById('loader');
  if (!loader) return;
  loader.classList.add('hidden');
  window.setTimeout(() => loader.remove(), 300);
}

export function showBootError(error: unknown): void {
  const node = document.getElementById('loader-error');
  if (!node) return;
  node.textContent = error instanceof Error ? error.message : String(error);
}
