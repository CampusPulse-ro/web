import { describe, expect, it } from 'vitest'
import { emptinessOf } from './howRead'

const NOW = 1_800_000_000_000
const HOUR = 3_600_000
const read = { data: [], isError: false, dataUpdatedAt: NOW - 1000, fetchStatus: 'idle' }
const old = { ...read, dataUpdatedAt: NOW - 20 * HOUR }
const first = { data: undefined, isError: false, dataUpdatedAt: 0, fetchStatus: 'fetching' }

describe('what a list without a deadline says', () => {
  it.each([
    ['both just read', read, read, 'nothing'],
    ['read again a moment later', read, { ...read, fetchStatus: 'fetching' }, 'nothing'],
    ['Campus Virtual isn’t in yet', read, first, 'waiting'],
    [
      'a copy from yesterday, being read again',
      read,
      { ...old, fetchStatus: 'fetching' },
      'waiting',
    ],
    ['a copy from yesterday, offline', read, { ...old, fetchStatus: 'paused' }, 'saved'],
    ['Campus Virtual doesn’t answer, a copy is there', read, { ...read, isError: true }, 'saved'],
    ['Campus Virtual doesn’t answer', read, { ...first, isError: true }, 'own'],
    ['Campus Virtual isn’t connected', read, 'notConnected', 'own'],
    ['no UPT account', read, 'unlinked', 'unlinked'],
    [
      'no UPT account, the student’s own from yesterday',
      { ...old, isError: true },
      'unlinked',
      'saved',
    ],
    ['the student’s own can’t be read', { ...first, isError: true }, read, 'unknown'],
    ['the student’s own aren’t in yet', first, read, 'waiting'],
  ] as const)('%s', (_, own, cv, said) => {
    expect(emptinessOf(own, cv, NOW)).toBe(said)
  })
})
