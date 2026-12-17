/**
 * Colored end-of-run message above the game canvas.
 *
 * The canvas fades to grayscale while `sfx_finish_busted` plays, but the text
 * lives in DOM so it keeps its color (Phaser text would be desaturated too).
 */
const ID = 'end-sting';

export function showEndSting(text: string, color: string): void {
  const element = document.getElementById(ID);
  if (!element) return;
  element.textContent = text;
  element.style.color = color;
  element.style.display = 'flex';
}

export function hideEndSting(): void {
  const element = document.getElementById(ID);
  if (!element) return;
  element.style.display = 'none';
}
