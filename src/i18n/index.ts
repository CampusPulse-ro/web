/**
 * Translations. Every user-facing text lives in `en.json` and `ro.json` under the same key;
 * components read it with `useTranslation()`. English is the default (the browser's
 * language is deliberately not used); the user's choice is remembered on this device.
 */
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

type English = typeof import('./en.json')
type Romanian = typeof import('./ro.json')
/** Romanian must have every key English has (a missing one is a type error here), and no key
 * English lacks (an orphan left over after a rename is one too). */
const sameKeys: [Romanian extends English ? true : never, English extends Romanian ? true : never] =
  [true, true]
void sameKeys

export const languages = ['en', 'ro'] as const
export type Language = (typeof languages)[number]
export const defaultLanguage: Language = 'en'

const storageKey = 'campuspulse.language'
const unsaidKey = 'campuspulse.languageUnsaid'

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (languages as readonly string[]).includes(value)
}

/** The language kept under `key`; none where storage is blocked (private mode, disabled cookies). */
function kept(key: string): Language | null {
  try {
    const value = localStorage.getItem(key)
    return isLanguage(value) ? value : null
  } catch {
    return null
  }
}

/** The language the student has chosen in this browser, if they ever did. */
export const chosenLanguage = () => kept(storageKey)
/** A choice the API doesn't have yet (`auth/accountLanguage.ts`). */
export const unsaidLanguage = () => kept(unsaidKey)
const savedLanguage = () => chosenLanguage() ?? defaultLanguage

/** Each language's texts in a chunk of their own: a student downloads only the one they read. */
const bundles: Record<Language, () => Promise<{ default: English }>> = {
  en: () => import('./en.json'),
  ro: () => import('./ro.json'),
}

/** Loads a language's texts (once). */
async function loadLanguage(language: Language): Promise<void> {
  if (i18n.hasResourceBundle(language, 'translation')) return
  const { default: texts } = await bundles[language]()
  i18n.addResourceBundle(language, 'translation', texts)
}

void i18n.use(initReactI18next).init({
  resources: {},
  partialBundledLanguages: true,
  lng: savedLanguage(),
  fallbackLng: defaultLanguage,
  supportedLngs: languages,
  // Initialised at once; the texts arrive with `languageReady`, which the first render waits for.
  initAsync: false,
  interpolation: { escapeValue: false }, // React escapes already
  returnNull: false,
})

document.documentElement.lang = i18n.language
i18n.on('languageChanged', (language) => {
  document.documentElement.lang = language
})

/** The language the app starts in. */
const startLanguage = isLanguage(i18n.language) ? i18n.language : defaultLanguage

/**
 * The texts of the language the app starts in (App.tsx renders once they're here). Set again once
 * they are: i18next works out `resolvedLanguage` (what dates are formatted in) from the languages
 * that have texts, and at `init` none had yet, so it would stay English (#135).
 */
export const languageReady: Promise<void> = loadLanguage(startLanguage).then(async () => {
  await i18n.changeLanguage(startLanguage)
})

/** The language currently shown. */
export function currentLanguage(): Language {
  return isLanguage(i18n.resolvedLanguage) ? i18n.resolvedLanguage : defaultLanguage
}

const choices = new Set<() => void>()
/** Hears of every language the student chooses here. */
export function onLanguageChosen(listener: () => void) {
  choices.add(listener)
  return () => void choices.delete(listener)
}

/** The student chooses the UI's language: switched, and remembered on this device. */
export function setLanguage(language: Language): void {
  void loadLanguage(language).then(() => i18n.changeLanguage(language))
  try {
    localStorage.setItem(storageKey, language)
    localStorage.setItem(unsaidKey, language)
  } catch {
    // storage blocked: the choice lasts for this visit only
  }
  for (const listener of choices) listener()
}

/** The API has it now (unless the student has chosen another one meanwhile). */
export function forgetUnsaidLanguage(language: Language): void {
  if (unsaidLanguage() !== language) return
  try {
    localStorage.removeItem(unsaidKey)
  } catch {
    // Nothing was kept.
  }
}

export default i18n
