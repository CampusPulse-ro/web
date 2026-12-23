import { describe, expect, it } from 'vitest'
import ro from './ro.json'

interface Texts {
  [key: string]: string | Texts
}
const all = (texts: Texts, path = ''): [string, string][] =>
  Object.entries(texts).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[path + key, value] as [string, string]]
      : all(value, `${path}${key}.`),
  )
/** The keys of the texts that match. */
const having = (pattern: RegExp) =>
  all(ro)
    .filter(([, text]) => pattern.test(text))
    .map(([key]) => key)

describe('the Romanian texts', () => {
  it('have ș and ț with a comma, not a cedilla', () => {
    expect(having(/[şţŞŢ]/)).toEqual([])
  })

  // "L-ai blocat pe {{name}}" and "cererea lui {{name}}" are wrong for every woman.
  it('do not make a man of whoever has the name', () => {
    expect(having(/\blui {{name}}|(\bl-|îl |să-l |-l )[^.]* pe {{name}}/i)).toEqual([])
  })

  it('put things on Campus Virtual ("pe"), the same everywhere', () => {
    expect(having(/\bîn Campus Virtual/i)).toEqual([])
  })

  // 20 and up take "de": "20 de fișiere".
  it('say "de" between a large number and what is counted', () => {
    const nouns =
      'cuvinte|fișiere|caractere|zile|ore|minute|răspunsuri|intrări|mesaje|membri|puncte'
    const wrong = all(ro).filter(
      ([key, text]) => key.endsWith('_other') && new RegExp(`{{count}} (${nouns})\\b`).test(text),
    )
    expect(wrong).toEqual([])
  })
})
