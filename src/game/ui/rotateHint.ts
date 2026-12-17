import type { I18n } from '../../services/i18n';

/**
 * The game is landscape-only. CSS shows/hides this overlay for coarse-pointer
 * portrait devices; this helper keeps its text in sync with the UI language.
 */
export function initRotateHint(i18n: I18n): () => void {
  const title = document.getElementById('rotate-title');
  const subtitle = document.getElementById('rotate-subtitle');

  const apply = (): void => {
    if (title) title.textContent = i18n.t('rotate.title');
    if (subtitle) subtitle.textContent = i18n.t('rotate.subtitle');
  };

  apply();
  return i18n.subscribe(apply);
}
