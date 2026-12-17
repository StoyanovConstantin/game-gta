import ru from '../content/i18n/ru.json';
import en from '../content/i18n/en.json';
import tr from '../content/i18n/tr.json';

export type Lang = 'ru' | 'en' | 'tr';

const DICTIONARIES: Record<Lang, Record<string, string>> = { ru, en, tr };

const LANG_LABELS: Record<Lang, string> = {
  ru: 'Русский',
  en: 'English',
  tr: 'Türkçe',
};

export const LANGUAGES: readonly Lang[] = ['ru', 'en', 'tr'];

/**
 * Yandex may report any ISO 639-1 code. Single-language games still must
 * auto-detect: nearby languages fall back to ru, everything else to en.
 */
export function normalizeLang(raw: string | undefined | null): Lang {
  const code = (raw ?? '').toLowerCase().slice(0, 2);
  if (code === 'ru' || code === 'be' || code === 'kk' || code === 'uk' || code === 'uz') return 'ru';
  if (code === 'tr') return 'tr';
  return 'en';
}

export class I18n {
  private lang: Lang = 'ru';
  private readonly listeners = new Set<(lang: Lang) => void>();

  init(rawLang: string): void {
    this.lang = normalizeLang(rawLang);
    this.applyDocumentLang();
  }

  get current(): Lang {
    return this.lang;
  }

  get label(): string {
    return LANG_LABELS[this.lang];
  }

  setLang(lang: Lang): void {
    if (this.lang === lang) return;
    this.lang = lang;
    this.applyDocumentLang();
    for (const listener of [...this.listeners]) listener(lang);
  }

  private applyDocumentLang(): void {
    if (typeof document !== 'undefined') document.documentElement.lang = this.lang;
  }

  /** Live language switching without restarting a running gameplay scene. */
  subscribe(listener: (lang: Lang) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  t(key: string, vars?: Record<string, string | number>): string {
    const dict = DICTIONARIES[this.lang] ?? DICTIONARIES.en;
    let text = dict[key] ?? DICTIONARIES.en[key] ?? key;
    if (vars) {
      for (const [name, value] of Object.entries(vars)) {
        text = text.split(`{${name}}`).join(String(value));
      }
    }
    return text;
  }
}
