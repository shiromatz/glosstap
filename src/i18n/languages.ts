export const choices = [
  'ja', 'en', 'es', 'ko', 'zh-Hans', 'zh-Hant', 'de', 'fr', 'it', 'pt-BR', 'pt-PT',
  'ar', 'bn', 'bg', 'ca', 'cs', 'da', 'el', 'fa', 'fi', 'he', 'hi', 'hr', 'hu', 'id',
  'lt', 'ms', 'nl', 'no', 'pl', 'ro', 'ru', 'sk', 'sv', 'ta', 'th', 'tr', 'uk', 'ur', 'vi',
] as const;
export type Locale = typeof choices[number];

// Match the Chrome interface locale independently of the user's answer language.
export function uiLocale(value: string): Locale {
  try {
    const tag = new Intl.Locale(value.replaceAll('_', '-'));
    if (tag.language === 'zh') {
      return tag.maximize().script === 'Hant' ? 'zh-Hant' : 'zh-Hans';
    }
    if (tag.language === 'pt') return tag.maximize().region === 'BR' ? 'pt-BR' : 'pt-PT';
    if (tag.language === 'nb' || tag.language === 'nn') return 'no';
    return choices.find(choice => choice === tag.language) ?? 'en';
  } catch { return 'en'; }
}

export const direction = (tag: Locale) => ['ar', 'fa', 'he', 'ur'].includes(tag) ? 'rtl' : 'ltr';

export function languageTag(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 64) return null;
  try {
    const tag = new Intl.Locale(value.replaceAll('_', '-')).baseName;
    return new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(tag) ? tag : null;
  } catch {
    return null;
  }
}

export function languageName(tag: string) {
  if (tag === 'zh-Hans') return '简体中文';
  if (tag === 'zh-Hant') return '繁體中文';
  return new Intl.DisplayNames([tag], { type: 'language' }).of(tag) || tag;
}

export function availableLanguages(ui: string): string[] {
  const browser = languageTag(ui);
  return [...new Set(browser ? [browser, ...choices] : choices)];
}

export const isEnglish = (tag: string) => /^en(?:-|$)/i.test(tag);
