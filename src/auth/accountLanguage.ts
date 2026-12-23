import { useEffect } from 'react'
import { api, unwrap, type Me } from '../api/client'
import {
  chosenLanguage,
  forgetUnsaidLanguage,
  onLanguageChosen,
  unsaidLanguage,
  type Language,
} from '../i18n'
import { updateUser } from './session'

/**
 * What to tell the API: the language the student has just chosen, or, when no app has said one yet, the
 * one they chose in this browser some time. Never only because this browser is in another language than
 * the account: that would turn the inbox of a phone in Romanian. Null: nothing.
 */
export function languageToSay(
  account: Me['language'],
  unsaid: Language | null,
  chosen: Language | null,
): Language | null {
  // An API that doesn't know languages yet.
  if (account === undefined) return null
  const language = unsaid ?? (account === null ? chosen : null)
  return language === account ? null : language
}

/** Our notifications are written in the student's language (`PUT /me/language`, api #205). */
export function useAccountLanguage(user: Me | null) {
  useEffect(() => {
    if (!user) return
    let saying: Language | null = null
    const say = async () => {
      const unsaid = unsaidLanguage()
      const language = languageToSay(user.language, unsaid, chosenLanguage())
      if (language === null) {
        if (unsaid && unsaid === user.language) forgetUnsaidLanguage(unsaid)
        return
      }
      if (language === saying) return
      saying = language
      try {
        unwrap(await api.PUT('/me/language', { body: { language } }))
        forgetUnsaidLanguage(language)
        updateUser({ ...user, language })
      } catch {
        // Said again after the next choice, or when the app is opened.
        saying = null
      }
    }
    void say()
    return onLanguageChosen(() => void say())
  }, [user])
}
