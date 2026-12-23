import { describe, expect, it } from 'vitest'
import { keptOnMount, readAllFresh, readFresh, readKept } from './kept'

const kept = { fresh: false }
const own = {}

/** Reads the list as a page would; what the API was asked for. */
async function read(list: string, answer = () => Promise.resolve('list')) {
  let asked: object = {}
  await readKept(list, undefined, (query) => {
    asked = query
    return answer()
  }).catch(() => undefined)
  return asked
}

describe('a list the API keeps a copy of', () => {
  it('is the copy when a page only opens', async () => {
    expect(keptOnMount('a')()).toBe(true)
    expect([await read('a'), await read('a')]).toEqual([kept, kept])
  })

  it('is read from Campus Virtual once when it is asked for, however new the saved one is', async () => {
    readFresh('b')
    expect(keptOnMount('b')()).toBe('always')
    expect([await read('b'), await read('b')]).toEqual([own, kept])
    expect(keptOnMount('b')()).toBe(true)
  })

  it('is read from Campus Virtual by the retry after a failure', async () => {
    expect(await read('c', () => Promise.reject(new Error('502')))).toEqual(kept)
    expect([await read('c'), await read('c')]).toEqual([own, kept])
  })

  it('and so is each of them after a new connection', async () => {
    await read('d')
    readAllFresh()
    expect([await read('d'), await read('e'), await read('d')]).toEqual([own, own, kept])
  })
})
