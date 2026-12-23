import type { PersistedClient } from '@tanstack/react-query-persist-client'
import { QueryClient, dehydrate } from '@tanstack/react-query'
import { expect, it } from 'vitest'
import { copyWithin } from './savedCache'

/** A cache of answers of about 1000 characters, each loaded at its time. */
function cacheOf(answers: [key: string, loadedAt: number][]): PersistedClient {
  const client = new QueryClient()
  for (const [key, updatedAt] of answers)
    client.setQueryData([key.split(' ')[0], key], 'x'.repeat(1000), { updatedAt })
  return { buster: '1:ana', timestamp: 9, clientState: dehydrate(client) }
}
const keysIn = (copy: string) =>
  (JSON.parse(copy) as PersistedClient).clientState.queries.map(({ queryKey }) => queryKey[1])

const cache = cacheOf([
  ['me', 1],
  ['campusVirtual course 1', 2],
  ['campusVirtual course 2', 4],
  ['campusVirtual course 3', 3],
])

it('saves everything that fits', () => {
  expect(copyWithin(cache, 100_000)).toBe(JSON.stringify(cache))
})

it('leaves out what was loaded longest ago when it doesn’t, but not the account', () => {
  const copy = copyWithin(cache, 4000)
  expect(copy.length).toBeLessThanOrEqual(4000)
  expect(keysIn(copy)).toEqual(['me', 'campusVirtual course 2'])
  expect(JSON.parse(copy)).toMatchObject({ buster: '1:ana', timestamp: 9 })
})
