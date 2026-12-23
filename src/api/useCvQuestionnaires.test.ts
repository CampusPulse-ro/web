import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from './client'
import { LOOK_AFTER, sendOnce } from './once'
import { countResponses } from './useCvQuestionnaires'

/** The questionnaire as Campus Virtual shows it now. */
let there: { canAnswer: boolean; submissions: { id: number }[] }
const lost = () => Promise.reject(new TypeError('Failed to fetch'))
let cmid = 0

beforeEach(() => {
  vi.useFakeTimers()
  there = { canAnswer: true, submissions: [{ id: 1 }] }
  cmid++
  vi.spyOn(api, 'GET').mockImplementation((() =>
    Promise.resolve({ data: { ...there }, response: new Response() })) as never)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

/** Sends, without hearing back; `meanwhile` is what happens to the questionnaire. */
async function send(meanwhile: () => void) {
  const sent = sendOnce(
    `questionnaire:${cmid}`,
    'answers',
    () => countResponses(cmid),
    () => {
      meanwhile()
      return lost()
    },
  )
  await vi.advanceTimersByTimeAsync(LOOK_AFTER.reduce((sum, ms) => sum + ms, 0))
  return sent
}

it('was sent when there is one more response', async () => {
  expect(await send(() => (there.submissions = [{ id: 1 }, { id: 2 }]))).toBe('done')
})

it('can’t be told once it takes no answers: one that was only begun is listed then too', async () => {
  const closed = () => (there = { canAnswer: false, submissions: [{ id: 1 }, { id: 2 }] })
  expect(await send(closed)).toBe('untold')
})

it('wasn’t sent when nothing changed', async () => {
  expect(await send(() => undefined)).toBe('missing')
})
