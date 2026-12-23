import { onlineManager } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CvSubmission } from '../../api/useCampusVirtualActivities'
import { lookFor, whatBecameOf, type Sent } from './arrived'

const BEFORE = '2026-12-15T09:00:00Z'
const NOW = '2026-12-15T09:30:00Z'
const submission = (more: object) =>
  ({
    status: 'submitted',
    text: '',
    files: [{ name: 'main.c', bytes: 120 }],
    modifiedAt: NOW,
    ...more,
  }) as unknown as CvSubmission
const sent = (more: Partial<Sent> = {}): Sent => ({
  before: BEFORE,
  files: [{ name: 'main.c', bytes: 120 }],
  text: null,
  submits: false,
  ...more,
})

describe('what became of a hand-in without an answer', () => {
  it('is there when it was saved since, with what was sent', () => {
    expect(whatBecameOf(sent(), submission({}))).toBe('there')
    // The first one of the assignment.
    expect(whatBecameOf(sent({ before: null }), submission({}))).toBe('there')
  })

  it('isn’t there while the version is the one from before, though the old file looks the same', () => {
    expect(whatBecameOf(sent(), submission({ modifiedAt: BEFORE }))).toBe('missing')
    expect(whatBecameOf(sent({ before: null }), submission({ modifiedAt: null, files: [] }))).toBe(
      'missing',
    )
  })

  it('goes by the text too, with the spaces and line ends Campus Virtual gives it', () => {
    const text = sent({ files: null, text: 'One line\r\n\r\nand another ' })
    expect(whatBecameOf(text, submission({ text: 'One line\nand another' }))).toBe('there')
    expect(whatBecameOf(text, submission({ text: 'Something else' }))).toBe('other')
  })

  it('says when something else is there now', () => {
    const others = submission({ files: [{ name: 'photos.zip', bytes: 9 }] })
    expect(whatBecameOf(sent(), others)).toBe('other')
  })

  it('knows a submission for grading by its status', () => {
    const submits = sent({ files: null, submits: true })
    expect(whatBecameOf(submits, submission({}))).toBe('there')
    expect(whatBecameOf(submits, submission({ status: 'draft', modifiedAt: BEFORE }))).toBe(
      'missing',
    )
    expect(whatBecameOf(submits, submission({ status: 'draft' }))).toBe('other')
  })
})

describe('looking for it', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => {
    onlineManager.setOnline(true)
    vi.useRealTimers()
  })

  /** Reads that answer these, in order (an error: Campus Virtual can't be read). */
  function look(...answers: ('there' | 'missing' | 'other' | Error)[]) {
    const read = vi.fn(() => {
      const next = answers.shift() ?? new Error('one read too many')
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
    })
    const said: string[] = []
    const gone = { now: false }
    const end = vi.fn()
    void lookFor({
      read,
      judge: (found) => found,
      say: (so) => said.push(so),
      stopped: () => gone.now,
    }).then(end)
    return { read, said, gone, end }
  }
  const offline = new Error('offline')

  it('says that it isn’t there, and still finds one that is saved late', async () => {
    const { said, end } = look('missing', 'missing', 'there')
    await vi.advanceTimersByTimeAsync(1500)
    expect(said).toEqual(['missing'])
    await vi.advanceTimersByTimeAsync(40_000)
    expect(end).toHaveBeenCalledWith({ became: 'there', found: 'there' })
  })

  it('says that it can’t tell while Campus Virtual can’t be read, and looks once there is a connection', async () => {
    onlineManager.setOnline(false)
    const { read, said, end } = look(offline, offline, offline, 'there')
    await vi.advanceTimersByTimeAsync(120_000)
    expect(said).toEqual(['unread', 'unread', 'unread'])
    expect(read).toHaveBeenCalledTimes(3)
    onlineManager.setOnline(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(end).toHaveBeenCalledWith({ became: 'there', found: 'there' })
  })

  it('keeps to what it once read: not there, not “can’t tell”', async () => {
    const { said, end } = look('missing', offline, offline)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(said).toEqual(['missing', 'missing', 'missing'])
    expect(end).toHaveBeenCalledWith(null)
  })

  it('stops when nobody asks any more', async () => {
    const { read, gone, end } = look('missing', 'there')
    await vi.advanceTimersByTimeAsync(1500)
    gone.now = true
    await vi.advanceTimersByTimeAsync(60_000)
    expect(read).toHaveBeenCalledTimes(1)
    expect(end).toHaveBeenCalledWith(null)
  })
})
