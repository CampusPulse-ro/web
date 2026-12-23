import { expect, it } from 'vitest'
import { languageToSay } from './accountLanguage'

it.each([
  ['the student’s choice', 'en', 'ro', 'ro', 'ro'],
  ['nothing when the account has it', 'ro', 'ro', 'ro', null],
  ['nothing only because this browser is in another one', 'ro', null, 'en', null],
  ['an earlier choice here, when no app has said one', null, null, 'ro', 'ro'],
  ['nothing the student didn’t choose', null, null, null, null],
  ['nothing to an API without languages', undefined, 'ro', 'ro', null],
] as const)('says %s', (_what, account, unsaid, chosen, says) => {
  expect(languageToSay(account, unsaid, chosen)).toBe(says)
})
