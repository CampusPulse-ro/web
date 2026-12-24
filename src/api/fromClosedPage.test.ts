import { expect, it } from 'vitest'
import { fromClosedPage } from './fromClosedPage'

/** What each request was told, and how to answer it. */
function requests() {
  const told: boolean[] = []
  const answers: (() => void)[] = []
  const send = (body: unknown) =>
    fromClosedPage(body, (keepalive) => {
      told.push(keepalive)
      return new Promise<void>((resolve) => answers.push(resolve))
    })
  return { told, answers, send }
}
/** A body of this many KB: "ă" is two bytes. */
const kilobytes = (count: number) => 'ă'.repeat(count * 512)

it('keeps small requests going, all together within what a browser takes', async () => {
  const { told, answers, send } = requests()
  const first = send(kilobytes(40))
  void send(kilobytes(30))
  void send(kilobytes(10))
  expect(told).toEqual([true, false, true])
  answers[0]()
  await first
  void send(kilobytes(45))
  expect(told.at(-1)).toBe(true)
  for (const answer of answers) answer()
})

it('gives the room back after a request that failed', async () => {
  await expect(fromClosedPage(kilobytes(50), () => Promise.reject(new Error()))).rejects.toThrow()
  const { told, answers, send } = requests()
  void send(kilobytes(50))
  expect(told).toEqual([true])
  answers[0]()
})
