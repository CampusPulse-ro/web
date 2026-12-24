import { describe, expect, it } from 'vitest'
import { handIn, type Steps } from './handIn'

const failure = new Error('502')

/** The end of an attempt, played through: what each try answers, and what each look finds. */
function play(
  tries: (string | Error)[],
  looks: (string | Error)[] = [],
  more: Partial<Steps<string>> = {},
) {
  const log: string[] = []
  const next = (from: (string | Error)[]) => {
    const step = from.shift()
    return step instanceof Error || step === undefined
      ? Promise.reject(step ?? new Error('one try too many'))
      : Promise.resolve(step)
  }
  const ended = handIn<string>({
    finish: () => (log.push('finish'), next(tries)),
    look: () => (log.push('look'), next(looks.length > 0 ? looks : ['running'])),
    hopeless: (error) => (error as Error).message === '401',
    asksToConnect: (error) => (error as Error).message === '409',
    isSignedOut: (error) => (error as Error).message === 'signed out',
    signedInAgain: () => (log.push('signed in'), Promise.resolve()),
    isOnline: () => true,
    backOnline: () => Promise.resolve(),
    pause: (ms) => (log.push(`${ms / 1000} s`), Promise.resolve()),
    say: (state) => void log.push(state),
    ...more,
  })
  return { ended, log }
}

describe('ending an attempt whose time ran out', () => {
  it('is done after one try when nothing is wrong', async () => {
    const { ended, log } = play(['finished'])
    expect(await ended).toBe('finished')
    expect(log).toEqual(['ending', 'finish'])
  })

  it('goes on after a failure, with longer pauses, reading the attempt between tries', async () => {
    const { ended, log } = play([...Array<Error>(6).fill(failure), 'finished'])
    expect(await ended).toBe('finished')
    expect(log.filter((entry) => entry.endsWith(' s'))).toEqual([
      '1 s',
      '2 s',
      '4 s',
      '8 s',
      '15 s',
      '15 s',
    ])
    expect(log.slice(0, 5)).toEqual(['ending', 'finish', 'look', '1 s', 'ending'])
  })

  it('stops when the attempt turns out to have ended, begun its grace period or got more time', async () => {
    expect(await play([failure], ['finished']).ended).toBe('finished')
    expect(await play([failure], ['overdue']).ended).toBe('overdue')
    expect(await play([failure], ['extended']).ended).toBe('extended')
  })

  it('says offline only while it is, and goes on when back', async () => {
    let online = false
    const { ended, log } = play(['finished'], [], {
      isOnline: () => online,
      backOnline: () => {
        online = true
        return Promise.resolve()
      },
    })
    expect(await ended).toBe('finished')
    expect(log).toEqual(['offline', 'ending', 'finish'])
  })

  it('says while it waits for a new connection to Campus Virtual, and tries on', async () => {
    const { ended, log } = play([new Error('409'), new Error('409'), 'finished'])
    expect(await ended).toBe('finished')
    expect(log.filter((entry) => !entry.endsWith(' s') && entry !== 'look')).toEqual([
      'ending',
      'finish',
      'reconnect',
      'finish',
      'reconnect',
      'finish',
    ])
  })

  it('waits for the student to sign in again, and hands in then', async () => {
    const { ended, log } = play([new Error('signed out'), 'finished'])
    expect(await ended).toBe('finished')
    expect(log).toEqual(['ending', 'finish', 'signIn', 'signed in', 'ending', 'finish'])
  })

  it('gives up only when asking again is pointless', async () => {
    expect(await play([new Error('401')]).ended).toBe('gone')
    expect(await play([failure], [new Error('401')]).ended).toBe('gone')
  })
})
