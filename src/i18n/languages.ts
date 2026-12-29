export type LanguageCode =
  | 'ru'
  | 'en'
  | 'pl'
  | 'uk'
  | 'de'
  | 'es'
  | 'fr'
  | 'pt'
  | 'zh'
  | 'ja'
  | 'ko'
  | 'tr';

export type LanguageGroup = 'primary' | 'additional';

export interface LanguageOption {
  code: LanguageCode;
  nativeName: string;
  ruName: string;
  shortCode: string;
  group: LanguageGroup;
}

export const DEFAULT_LANGUAGE: LanguageCode = 'ru';
export const LANGUAGE_STORAGE_KEY = 'kast-pack.language';

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  // Primary languages requested by user
  { code: 'ru', nativeName: 'Русский', ruName: 'Русский', shortCode: 'RU', group: 'primary' },
  { code: 'en', nativeName: 'English', ruName: 'Английский', shortCode: 'EN', group: 'primary' },
  { code: 'pl', nativeName: 'Polski', ruName: 'Польский', shortCode: 'PL', group: 'primary' },

  // Popular additional languages
  { code: 'uk', nativeName: 'Українська', ruName: 'Украинский', shortCode: 'UK', group: 'additional' },
  { code: 'de', nativeName: 'Deutsch', ruName: 'Немецкий', shortCode: 'DE', group: 'additional' },
  { code: 'es', nativeName: 'Español', ruName: 'Испанский', shortCode: 'ES', group: 'additional' },
  { code: 'fr', nativeName: 'Français', ruName: 'Французский', shortCode: 'FR', group: 'additional' },
  { code: 'pt', nativeName: 'Português', ruName: 'Португальский', shortCode: 'PT', group: 'additional' },
  { code: 'zh', nativeName: '中文', ruName: 'Китайский', shortCode: 'ZH', group: 'additional' },
  { code: 'ja', nativeName: '日本語', ruName: 'Японский', shortCode: 'JA', group: 'additional' },
  { code: 'ko', nativeName: '한국어', ruName: 'Корейский', shortCode: 'KO', group: 'additional' },
  { code: 'tr', nativeName: 'Türkçe', ruName: 'Турецкий', shortCode: 'TR', group: 'additional' },
] as const;

export const PRIMARY_LANGUAGES = SUPPORTED_LANGUAGES.filter((l) => l.group === 'primary');
export const ADDITIONAL_LANGUAGES = SUPPORTED_LANGUAGES.filter((l) => l.group === 'additional');

const SUPPORTED_SET = new Set<string>(SUPPORTED_LANGUAGES.map((l) => l.code));

export function isSupportedLanguage(value: unknown): value is LanguageCode {
  return typeof value === 'string' && SUPPORTED_SET.has(value);
}

export function getLanguageMeta(code: LanguageCode): LanguageOption {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) ?? SUPPORTED_LANGUAGES[0];
}

export function resolveInitialLanguage(stored: unknown): LanguageCode {
  if (isSupportedLanguage(stored)) return stored;
  return DEFAULT_LANGUAGE;
}
