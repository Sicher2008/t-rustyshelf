// Supported interface languages and their CLDR plural-form mapping.
// Source of truth for the compiler (scripts/i18n/build.mjs) and language metadata.
export const LANGUAGES = {
  en: { locale: "en", htmlLang: "en", pluralMap: { one: 0, other: 1 } },
  pt: { locale: "pt-BR", htmlLang: "pt-BR", pluralMap: { one: 0, many: 1, other: 1 } },
  ru: { locale: "ru", htmlLang: "ru", pluralMap: { one: 0, few: 1, many: 2, other: 2 } },
};
