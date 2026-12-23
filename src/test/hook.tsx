import { renderToString } from 'react-dom/server'
import i18n, { languageReady, setLanguage, type Language } from '../i18n'

/** The app in `language`, as the student switches it: its texts load first. */
async function speak(language: Language) {
  await languageReady
  if (i18n.language === language) return
  const changed = new Promise((done) => i18n.on('languageChanged', done))
  setLanguage(language)
  await changed
}

/** What a hook answers in one language, rendered once. */
export async function hookIn<T>(language: Language, hook: () => T): Promise<T> {
  await speak(language)
  let answer: { value: T } | undefined
  function Probe() {
    answer = { value: hook() }
    return null
  }
  renderToString(<Probe />)
  if (!answer) throw new Error('The hook never ran')
  return answer.value
}
