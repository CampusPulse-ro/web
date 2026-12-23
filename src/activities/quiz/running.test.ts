import { describe, expect, it } from 'vitest'
import { countdown } from './running'

const MIN = 60_000

describe('the time left in a running quiz', () => {
  it('counts down a time limit, however long', () => {
    expect(countdown(90 * MIN, true)).toBe(90 * MIN)
    expect(countdown(-MIN, true)).toBe(0)
  })

  it('without one, only the last hour before the quiz closes', () => {
    expect(countdown(7 * 24 * 60 * MIN, false)).toBeNull()
    expect(countdown(59 * MIN, false)).toBe(59 * MIN)
  })

  it('says nothing for a quiz that never ends', () => {
    expect(countdown(null, true)).toBeNull()
  })
})
