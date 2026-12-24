import { onlineManager } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QuizServer } from '../../test/quizServer'
import { ApiError } from '../../api/client'
import type { CvQuizFinish } from '../../api/useCvQuizzes'
import { AttemptSession } from './session'
import { forgetKept } from './waiting'

const SECOND = 1000
const text = (value: string) => ({ text: value, unit: null })
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
/** The end of an attempt of one minute that starts now. */
const start = () => Date.now() + 60 * SECOND

let stops: ((send: boolean) => void)[] = []
/** The attempt opened in this browser. */
function open(server: QuizServer) {
  const session = new AttemptSession(server.page(), server.api)
  const stop = session.start()
  stops.push(stop)
  return Object.assign(session, { close: () => stop(true) })
}
const shown = (session: AttemptSession, slot: number) => session.snapshot().drafts.get(slot)?.text
/** What the student is told Campus Virtual may not have: the words, and the files. */
const missing = (session: AttemptSession) =>
  [...session.snapshot().unsent].map(([slot, { draft, files }]) => [
    slot,
    draft?.text ?? '',
    ...files,
  ])
const file = (name: string) => new File(['x'], name)

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-15T10:00:00Z') })
  localStorage.clear()
  onlineManager.setOnline(true)
})
afterEach(() => {
  for (const stop of stops) stop(false)
  stops = []
  vi.useRealTimers()
})

describe('answers given on two devices', () => {
  it('shows the newer one from the phone when the laptop comes back, and offers its own', async () => {
    const server = new QuizServer()
    const before = open(server)
    onlineManager.setOnline(false)
    before.setDraft(1, text('laptop'))
    await wait(5 * SECOND)
    expect(before.snapshot().save.kind).toBe('offline')
    before.close()
    server.elsewhere(1, 'phone')
    onlineManager.setOnline(true)

    const after = open(server)
    await wait(5 * SECOND)
    expect([server.text(1), shown(after, 1)]).toEqual(['phone', 'phone'])
    expect(after.snapshot().changedElsewhere).toBe(true)
    after.takeBack(1)
    await wait(5 * SECOND)
    expect(server.text(1)).toBe('laptop')
  })

  it('sends an answer of the laptop only when it was the last one given', async () => {
    const server = new QuizServer(Date.now() + 600 * SECOND)
    const session = open(server)
    server.fault('save', 'gateway')
    session.setDraft(1, text('laptop, old'))
    await wait(4 * SECOND)
    onlineManager.setOnline(false)
    await wait(300 * SECOND)
    server.elsewhere(1, 'phone, newer')
    // Back online half a minute after the end.
    await wait(320 * SECOND)
    onlineManager.setOnline(true)
    await wait(5 * SECOND)
    expect([server.state, server.text(1)]).toEqual(['finished', 'phone, newer'])
    expect(missing(session)).toEqual([[1, 'laptop, old']])
  })

  it('shows the saved answer when a slow page read comes back after it', async () => {
    const server = new QuizServer()
    const session = open(server)
    server.slow.readPage = [300, 2500]
    session.setDraft(1, text('one'))
    await wait(5 * SECOND)
    void session.goTo(0)
    await wait(100)
    session.setDraft(1, text('one two'))
    void session.flush()
    await wait(10 * SECOND)
    expect([server.text(1), shown(session, 1)]).toEqual(['one two', 'one two'])
    expect(session.snapshot().changedElsewhere).toBe(false)
  })

  it('sends kept answers of pages that are not open, unless they were answered since', async () => {
    const server = new QuizServer()
    const before = open(server)
    await before.goTo(1)
    onlineManager.setOnline(false)
    before.setDraft(1, text('one'))
    before.setDraft(2, text('two'))
    before.close()
    server.elsewhere(2, 'phone')
    onlineManager.setOnline(true)
    const after = open(server)
    await wait(5 * SECOND)
    expect([server.text(1), server.text(2)]).toEqual(['one', 'phone'])
    expect(after.snapshot().questions.get(2)?.input?.text).toBe('phone')
  })

  it('submits kept answers of pages that were not opened this time', async () => {
    const server = new QuizServer()
    const before = open(server)
    await before.goTo(1)
    onlineManager.setOnline(false)
    before.setDraft(2, text('two'))
    before.close()
    onlineManager.setOnline(true)
    const after = open(server)
    expect(await after.submit()).toBe(true)
    expect([server.state, server.text(2)]).toEqual(['finished', 'two'])
  })

  it("goes on from its own save when that one's answer was lost, without a word", async () => {
    const server = new QuizServer()
    const session = open(server)
    server.fault('save', 'lost')
    session.setDraft(1, text('one'))
    await wait(4 * SECOND)
    expect(session.snapshot().save.kind).toBe('failed')
    session.setDraft(1, text('one two'))
    await wait(4 * SECOND)
    expect(server.text(1)).toBe('one two')
    expect(session.snapshot().changedElsewhere).toBe(false)
  })

  it("doesn't use up a try on another device's answer", async () => {
    const server = new QuizServer()
    const session = open(server)
    session.setDraft(1, text('laptop'))
    await wait(SECOND)
    server.elsewhere(1, 'phone')
    await session.check(1)
    expect(server.calls).not.toContain('check')
    expect(shown(session, 1)).toBe('phone')
  })

  it("doesn't let a flag hide that a question was answered elsewhere", async () => {
    const server = new QuizServer()
    const session = open(server)
    session.setDraft(1, text('laptop'))
    server.elsewhere(1, 'phone')
    await session.flag(1, true)
    await wait(5 * SECOND)
    expect(server.text(1)).toBe('phone')
    expect(session.snapshot().changedElsewhere).toBe(true)
  })
})

describe('one answer Campus Virtual refuses', () => {
  it('is marked, and keeps neither the others nor the submission back', async () => {
    const server = new QuizServer()
    const session = open(server)
    await session.goTo(1)
    session.setDraft(1, text('no!'))
    session.setDraft(2, text('yes'))
    await wait(5 * SECOND)
    expect(server.text(2)).toBe('yes')
    expect(session.snapshot().waiting.get(1)?.refused).toBe(true)
    expect(await session.submit()).toBe(true)
    expect(session.snapshot().result?.state).toBe('finished')
    expect(missing(session)).toEqual([[1, 'no!']])
  })

  it('is found out when the refusal names none', async () => {
    const server = new QuizServer()
    server.unnamed = true
    const session = open(server)
    await session.goTo(1)
    session.setDraft(1, text('no!'))
    session.setDraft(2, text('yes'))
    await wait(5 * SECOND)
    expect(server.text(2)).toBe('yes')
    expect(session.snapshot().waiting.get(1)?.refused).toBe(true)
  })

  it('goes again once the student changes it', async () => {
    const server = new QuizServer()
    const session = open(server)
    session.setDraft(1, text('no!'))
    await wait(5 * SECOND)
    session.setDraft(1, text('no'))
    await wait(5 * SECOND)
    expect(server.text(1)).toBe('no')
  })

  it("isn't one that was checked already, when only that answer was lost", async () => {
    const server = new QuizServer()
    const session = open(server)
    session.setDraft(1, text('one'))
    server.fault('check', 'lost')
    server.fault('readPage', 'gateway')
    await expect(session.check(1)).rejects.toThrow()
    await session.goTo(1)
    session.setDraft(2, text('two'))
    await wait(5 * SECOND)
    expect(server.text(2)).toBe('two')
  })
})

describe('something that went in, but whose answer says otherwise', () => {
  it('a save is not sent again, and nothing says that it failed', async () => {
    const server = new QuizServer()
    const session = open(server)
    server.fault('save', 'written')
    session.setDraft(1, text('one'))
    await wait(5 * SECOND)
    expect(server.calls).toEqual(['save', 'readPage'])
    expect([session.snapshot().save.kind, session.snapshot().waiting.size]).toEqual(['saved', 0])
  })

  it('Check and Try again show what they did', async () => {
    const server = new QuizServer()
    const session = open(server)
    session.setDraft(1, text('one'))
    server.fault('check', 'lost')
    await session.check(1)
    expect(session.snapshot().questions.get(1)?.canCheck).toBe(false)
    server.fault('tryAgain', 'lost')
    await session.tryAgain(1)
    expect(session.snapshot().questions.get(1)?.canCheck).toBe(true)
    server.fault('tryAgain', 'gateway')
    server.fault('check', 'gateway')
    await expect(session.check(1)).rejects.toThrow()
    expect(server.calls.filter((call) => call === 'check')).toHaveLength(2)
  })

  it('what was typed since is not taken for an older answer than the one that went in', async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    server.slow.next = [SECOND, 0]
    session.setDraft(1, text('one'))
    server.fault('next', 'half')
    const moved = expect(session.moveOn()).rejects.toThrow()
    await wait(500)
    session.setDraft(1, text('one and more'))
    await wait(SECOND)
    await moved
    await wait(5 * SECOND)
    expect([server.text(1), shown(session, 1)]).toEqual(['one and more', 'one and more'])
    expect(session.snapshot().changedElsewhere).toBe(false)
  })

  it('a submission shows its result, also when that can only be read later', async () => {
    const server = new QuizServer()
    const session = open(server)
    server.fault('finish', 'written')
    server.fault('quiz', 'gateway')
    const submitted = session.submit()
    await wait(5 * SECOND)
    expect(await submitted).toBe(true)
    expect(session.snapshot().result?.state).toBe('finished')
    expect(server.calls.filter((call) => call === 'finish')).toHaveLength(1)
  })
})

describe('typing while a file uploads', () => {
  it('stays, and is saved', async () => {
    const server = new QuizServer()
    const session = open(server)
    session.setDraft(1, text('before'))
    server.slow.attach = [20 * SECOND, 0]
    const uploaded = session.attach(1, [], [])
    await wait(SECOND)
    session.setDraft(1, text('before and after'))
    await wait(5 * SECOND)
    expect(server.text(1)).toBe('before and after')
    session.setDraft(1, text('before, after and later'))
    await wait(14.5 * SECOND)
    await uploaded
    expect(shown(session, 1)).toBe('before, after and later')
    await wait(5 * SECOND)
    expect(server.text(1)).toBe('before, after and later')
  })
})

describe('a file on its way', () => {
  it('is waited for by Submit and by Next', async () => {
    const server = new QuizServer()
    const session = open(server)
    server.slow.attach = [20 * SECOND, 0]
    void session.attach(1, [], [file('photo.jpg')])
    expect(session.snapshot().uploading.get(1)).toEqual(['photo.jpg'])
    const submitted = session.submit()
    await wait(19 * SECOND)
    expect(server.state).toBe('inProgress')
    await wait(2 * SECOND)
    expect(await submitted).toBe(true)
    expect([server.state, server.files(1)]).toEqual(['finished', ['photo.jpg']])

    const pages = new QuizServer(null, 'autosubmit', true)
    const other = open(pages)
    pages.slow.attach = [20 * SECOND, 0]
    void other.attach(1, [], [file('photo.jpg')])
    const moved = other.moveOn()
    await wait(19 * SECOND)
    expect(pages.currentPage).toBe(0)
    await wait(2 * SECOND)
    await moved
    expect([pages.currentPage, pages.files(1)]).toEqual([1, ['photo.jpg']])
  })

  it('that does not get in keeps the attempt open, for the student to see', async () => {
    const server = new QuizServer()
    const session = open(server)
    server.slow.attach = [5 * SECOND, 0]
    server.fault('attach', 'gateway')
    const uploaded = expect(session.attach(1, [], [file('photo.jpg')])).rejects.toThrow()
    const submitted = expect(session.submit()).rejects.toThrow()
    await wait(6 * SECOND)
    await Promise.all([uploaded, submitted])
    expect(server.state).toBe('inProgress')
  })

  it('goes in with the finish when it arrives in the last seconds', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    server.slow.attach = [20 * SECOND, 0]
    await wait(43 * SECOND)
    void session.attach(1, [], [file('photo.jpg')])
    await wait(30 * SECOND)
    expect([server.state, server.files(1)]).toEqual(['finished', ['photo.jpg']])
    expect(missing(session)).toEqual([])
  })

  it('is waited for a few seconds after the end, and then named as missing', async () => {
    const server = new QuizServer(start(), 'grace')
    const session = open(server)
    server.slow.attach = [60 * SECOND, 0]
    await wait(43 * SECOND)
    const uploaded = expect(session.attach(1, [], [file('photo.jpg')])).rejects.toThrow('ending')
    await wait(24 * SECOND)
    expect(server.state).toBe('inProgress')
    await wait(3 * SECOND)
    await uploaded
    expect(server.state).toBe('overdue')
    expect(missing(session)).toEqual([[1, '', 'photo.jpg']])
  })

  it('can be stopped by the student, who can then submit', async () => {
    const server = new QuizServer()
    const session = open(server)
    server.slow.attach = [60 * SECOND, 0]
    const uploaded = expect(session.attach(1, [], [file('photo.jpg')])).rejects.toThrow('stopped')
    await wait(SECOND)
    session.stopUploads()
    await uploaded
    expect(session.snapshot().uploading.size).toBe(0)
    expect(await session.submit()).toBe(true)
  })

  it('leaves what is typed meanwhile alone, though its save comes before the word of the upload', async () => {
    const server = new QuizServer()
    const session = open(server)
    session.setDraft(1, text('before'))
    await wait(4 * SECOND)
    server.slow.attach = [8 * SECOND, 1.5 * SECOND]
    const uploaded = session.attach(1, [], [file('photo.jpg')])
    await wait(5.5 * SECOND)
    session.setDraft(1, text('before, and a paragraph'))
    await wait(10 * SECOND)
    await uploaded
    expect([server.text(1), shown(session, 1)]).toEqual([
      'before, and a paragraph',
      'before, and a paragraph',
    ])
    expect(session.snapshot()).toMatchObject({ changedElsewhere: false, waiting: new Map() })
    expect(session.snapshot().questions.get(1)?.input?.essay?.files).toHaveLength(1)
  })
})

describe('a sequential quiz', () => {
  it('goes on after a Next whose answer was lost', async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    session.setDraft(1, text('one'))
    server.fault('next', 'lost')
    server.fault('readPage', 'gateway')
    await expect(session.moveOn()).rejects.toThrow()
    await wait(SECOND)
    await session.moveOn()
    expect([session.snapshot().page, server.currentPage, server.text(1)]).toEqual([1, 1, 'one'])
    expect(session.snapshot().unsent.size).toBe(0)
    await wait(SECOND)
    await session.moveOn()
    expect(session.snapshot().page).toBe(2)
  })

  it("goes on when the answers went but the page didn't turn", async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    session.setDraft(1, text('one'))
    server.fault('next', 'half')
    await expect(session.moveOn()).rejects.toThrow()
    await wait(SECOND)
    await session.moveOn()
    expect([session.snapshot().page, server.text(1)]).toEqual([1, 'one'])
    expect(session.snapshot().changedElsewhere).toBe(false)
  })

  it('stays on a page that came up by itself just before Next was pressed', async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    await wait(SECOND)
    server.currentPage = 1
    session.show(server.page())
    await wait(200)
    await session.moveOn(1)
    expect([session.snapshot().page, server.currentPage]).toEqual([1, 1])
    await wait(SECOND)
    await session.moveOn(1)
    expect(session.snapshot().page).toBe(2)
  })

  it('stays on a page that has just come up when Next is pressed again', async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    await session.moveOn()
    await wait(200)
    await session.moveOn()
    expect(session.snapshot().page).toBe(1)
  })

  it('keeps the page still while Next is on its way, and tells of what was changed all the same', async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    server.slow.next = [3 * SECOND, SECOND]
    session.setDraft(1, text('A'))
    const moved = session.moveOn()
    await wait(SECOND)
    expect(session.snapshot().moving).toBe(true)
    session.setDraft(1, text('B'))
    await wait(4 * SECOND)
    await moved
    expect(session.snapshot()).toMatchObject({ moving: false, page: 1 })
    expect(server.text(1)).toBe('A')
    expect(missing(session)).toEqual([[1, 'B']])
  })

  it('tells of an answer that the phone has left behind', async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    session.setDraft(1, text('laptop'))
    server.currentPage = 1
    await wait(SECOND)
    await session.moveOn()
    expect(session.snapshot().page).toBe(1)
    expect(missing(session)).toEqual([[1, 'laptop']])
  })

  it('tells of a correction made after a Next that had arrived', async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    session.setDraft(1, text('one'))
    server.fault('next', 'lost')
    server.fault('readPage', 'gateway')
    await expect(session.moveOn()).rejects.toThrow()
    await wait(SECOND)
    session.setDraft(1, text('one, corrected'))
    await wait(SECOND)
    await session.moveOn()
    expect([session.snapshot().page, server.text(1)]).toEqual([1, 'one'])
    expect(missing(session)).toEqual([[1, 'one, corrected']])
  })

  it('stays when the page was answered on another device since', async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    await wait(SECOND)
    server.elsewhere(1, 'phone')
    await session.moveOn()
    expect([session.snapshot().page, shown(session, 1)]).toEqual([0, 'phone'])
    expect(session.snapshot().changedElsewhere).toBe(true)
    await wait(SECOND)
    await session.moveOn()
    expect([session.snapshot().page, server.text(1)]).toEqual([1, 'phone'])
  })

  it('takes one page for a double click', async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    await Promise.all([session.moveOn(), session.moveOn()])
    expect([session.snapshot().page, server.currentPage]).toEqual([1, 1])
  })

  it('is not held up by an answer kept from a page already left', async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    onlineManager.setOnline(false)
    session.setDraft(1, text('late'))
    server.currentPage = 1
    onlineManager.setOnline(true)
    await wait(5 * SECOND)
    expect(session.snapshot().save.kind).toBe('saved')
    expect(session.snapshot().page).toBe(1)
    // It can't be sent any more, and the student is told.
    expect(missing(session)).toEqual([[1, 'late']])
  })
})

describe('submitting', () => {
  it.each([7, 1.5])(
    'in the last %f seconds of a quiz with a grace period submits it, not only ends its time',
    async (left) => {
      const server = new QuizServer(Date.now() + 60 * SECOND, 'grace')
      const session = open(server)
      server.slow.finish = [2 * SECOND, 0]
      await wait((60 - left) * SECOND)
      session.setDraft(1, text('last'))
      const submitted = session.submit()
      expect(session.snapshot().timeUp).toBe(null)
      await wait(100)
      expect(session.snapshot().timeUp).toBe('sending')
      await wait(5 * SECOND)
      expect(await submitted).toBe(true)
      expect([server.state, server.text(1)]).toEqual(['finished', 'last'])
      expect(session.snapshot()).toMatchObject({ timeUp: null, result: { state: 'finished' } })
    },
  )

  it('behind a slow save, across the end, still submits', async () => {
    const server = new QuizServer(Date.now() + 60 * SECOND, 'grace')
    const session = open(server)
    server.slow.save = [6.5 * SECOND, SECOND]
    await wait(46 * SECOND)
    session.setDraft(1, text('x'))
    await wait(7 * SECOND)
    const submitted = session.submit()
    await wait(15 * SECOND)
    expect(await submitted).toBe(true)
    expect([server.state, server.text(1)]).toEqual(['finished', 'x'])
  })

  it('shows how it ended when it was submitted on the phone, whatever is pressed', async () => {
    for (const press of ['goTo', 'summary', 'submit'] as const) {
      const server = new QuizServer()
      const session = open(server)
      server.state = 'finished'
      const pressed = press === 'goTo' ? session.goTo(1) : session[press]()
      await pressed.catch(() => undefined)
      expect(session.snapshot().result?.state).toBe('finished')
    }
  })

  it('whose answer was lost shows how it ended', async () => {
    const server = new QuizServer()
    const session = open(server)
    session.setDraft(1, text('one'))
    server.fault('finish', 'lost')
    expect(await session.submit()).toBe(true)
    expect(session.snapshot().result?.state).toBe('finished')
    expect(session.snapshot().unsent.size).toBe(0)
  })

  it('that never arrived can be done again', async () => {
    const server = new QuizServer()
    const session = open(server)
    server.fault('finish', 'gateway')
    await expect(session.submit()).rejects.toThrow()
    expect(session.snapshot().result).toBeNull()
    expect(await session.submit()).toBe(true)
  })

  it('waits when something was answered on another device, so that the student sees it first', async () => {
    const server = new QuizServer()
    const session = open(server)
    session.setDraft(1, text('laptop'))
    server.elsewhere(1, 'phone')
    expect(await session.submit()).toBe(false)
    expect(server.state).toBe('inProgress')
    expect(await session.submit()).toBe(true)
  })

  it("isn't undone by a read that was still on its way", async () => {
    const server = new QuizServer()
    const session = open(server)
    const late = server.page(1)
    server.api.readPage = async () => {
      await new Promise((resolve) => setTimeout(resolve, 5 * SECOND))
      return late
    }
    const turned = session.goTo(1)
    await wait(SECOND)
    const submitted = session.submit()
    await wait(5 * SECOND)
    expect(await submitted).toBe(true)
    await turned
    expect(session.snapshot().attempt.state).toBe('finished')
  })
})

describe('when the time runs out', () => {
  it('hands in what was typed until the last second, reading nothing before', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    session.setDraft(1, text('early'))
    await wait(55 * SECOND)
    session.setDraft(1, text('early and last'))
    server.calls.length = 0
    await wait(6 * SECOND)
    expect(server.calls).toEqual(['finish'])
    expect(server.text(1)).toBe('early and last')
    expect(session.snapshot()).toMatchObject({ timeUp: 'auto', result: { state: 'finished' } })
    expect(session.snapshot().unsent.size).toBe(0)
  })

  it('takes the last answers along when the student submits in the last seconds', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    await wait(57.5 * SECOND)
    session.setDraft(1, text('last'))
    expect(await session.submit()).toBe(true)
    expect([server.state, server.text(1)]).toEqual(['finished', 'last'])
    expect(session.snapshot().unsent.size).toBe(0)
  })

  it('lets nothing else ask for the attempt around the end, whatever is pressed', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    await wait(55 * SECOND)
    session.setDraft(1, text('last'))
    server.calls.length = 0
    server.fault('finish', 'gateway')
    const press = async () => {
      const pressed = [
        () => session.goTo(1),
        session.summary,
        () => session.check(1),
        () => session.tryAgain(1),
        () => session.attach(1, [], [file('photo.jpg')]),
      ]
      for (const one of pressed) await expect(one()).rejects.toThrow('ending')
      await session.flag(1, true)
    }
    await press()
    expect(server.calls).toEqual([])
    await wait(5.5 * SECOND)
    void press()
    await wait(5 * SECOND)
    expect(server.calls).toEqual(['finish', 'finish'])
    expect(server.text(1)).toBe('last')
  })

  it('asks for nothing in the last eight seconds after something that began before them', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    server.slow.check = [8 * SECOND, 0]
    session.setDraft(1, text('one'))
    await wait(45 * SECOND)
    server.calls.length = 0
    server.elsewhere(1, 'phone')
    // It is refused with 7 seconds left: why isn't looked up any more.
    const checked = expect(session.check(1)).rejects.toThrow()
    await wait(SECOND)
    // This one waits for the check, and then it is too late.
    const turned = expect(session.goTo(2)).rejects.toThrow('ending')
    await wait(8 * SECOND)
    await Promise.all([checked, turned])
    expect(server.calls).toEqual(['check'])
    // Its time is up, and nothing is left to send: only the quiz is asked, until other devices have gone.
    await wait(7 * SECOND)
    expect(server.calls).toEqual(['check', 'quiz'])
    await wait(14 * SECOND)
    expect(server.calls).toEqual(['check', 'quiz', 'finish'])
  })

  it.each([300, 1500])(
    'loses nothing to a page change right before it, with %i ms for each call',
    async (ms) => {
      for (let left = 12; left > 2; left -= 0.7) {
        const server = new QuizServer(start(), 'abandon')
        Object.assign(server.slow, {
          readPage: [ms, 100],
          save: [3 * ms, 100],
          summary: [2 * ms, 100],
          finish: [2 * ms, 100],
        })
        const session = open(server)
        await wait((60 - left - 2) * SECOND)
        session.setDraft(1, text('typed just before'))
        await wait(2 * SECOND)
        void session
          .goTo(1)
          .then(session.summary)
          .catch(() => undefined)
        await wait((left + 15) * SECOND)
        expect([left, server.state, server.text(1)]).toEqual([
          left,
          'finished',
          'typed just before',
        ])
        session.close()
        localStorage.clear()
      }
    },
  )

  it('hands in kept answers of a page that there was no time to read any more', async () => {
    const server = new QuizServer(start())
    const before = open(server)
    await before.goTo(1)
    onlineManager.setOnline(false)
    before.setDraft(2, text('two'))
    before.close()
    onlineManager.setOnline(true)
    await wait(51 * SECOND)
    server.slow.summary = [2 * SECOND, 0]
    const after = open(server)
    await wait(25 * SECOND)
    expect([server.state, server.text(2)]).toEqual(['finished', 'two'])
    expect(missing(after)).toEqual([])
  })

  it('goes by the server when that says it is time, whatever the clock here says', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    // The teacher cut it short.
    server.endsAt = Date.now() + 10 * SECOND
    await wait(4 * SECOND)
    session.setDraft(1, text('last'))
    await wait(12 * SECOND)
    expect([server.state, server.text(1)]).toEqual(['finished', 'last'])
    expect(session.snapshot()).toMatchObject({ timeUp: 'auto', save: { kind: 'saved' } })
  })

  it('keeps the time by the fastest answer: a slow one tells an old time', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    server.slow.readPage = [0, 25 * SECOND]
    void session.goTo(1)
    await wait(47 * SECOND)
    session.setDraft(2, text('last'))
    await wait(28 * SECOND)
    expect([server.state, server.text(2)]).toEqual(['finished', 'last'])
    expect(server.calls.filter((call) => call === 'finish')).toHaveLength(1)
  })

  it('still shows the pages the student has seen in the last seconds, without reading them', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    await session.goTo(1)
    session.setDraft(2, text('two'))
    await wait(52 * SECOND)
    server.calls.length = 0
    await session.goTo(0)
    expect([session.snapshot().page, session.snapshot().nextPage]).toEqual([0, 1])
    await session.goTo(1)
    expect([session.snapshot().page, shown(session, 2)]).toEqual([1, 'two'])
    expect(server.calls).toEqual([])
  })

  it.each(['autosubmit', 'grace', 'abandon'] as const)(
    'keeps trying after gateway errors, and the last answers still get in (%s)',
    async (rule) => {
      const server = new QuizServer(start(), rule)
      const session = open(server)
      await wait(55 * SECOND)
      session.setDraft(1, text('last'))
      for (let i = 0; i < 3; i++) server.fault('finish', 'gateway')
      await wait(20 * SECOND)
      expect(server.text(1)).toBe('last')
      expect(session.snapshot().timeUp).toBe(rule === 'grace' ? 'grace' : 'auto')
      expect(session.snapshot().unsent.size).toBe(0)
    },
  )

  it("isn't stopped by a save that is still on its way", async () => {
    const server = new QuizServer(start())
    const session = open(server)
    const save = server.api.save
    server.api.save = async (answers) => {
      const saved = await save(answers)
      await new Promise((resolve) => setTimeout(resolve, 30 * SECOND))
      return saved
    }
    await wait(45 * SECOND)
    session.setDraft(1, text('one'))
    await wait(12 * SECOND)
    session.setDraft(1, text('one two'))
    await wait(10 * SECOND)
    expect([server.state, server.text(1)]).toEqual(['finished', 'one two'])
  })

  it('offline: a grace period can still be submitted, and says which answers may be missing', async () => {
    const server = new QuizServer(start(), 'grace')
    const session = open(server)
    await wait(30 * SECOND)
    onlineManager.setOnline(false)
    session.setDraft(1, text('offline'))
    await wait(40 * SECOND)
    expect(session.snapshot().timeUp).toBe('offline')
    // Moodle began the grace period by itself meanwhile.
    server.expire()
    onlineManager.setOnline(true)
    await wait(5 * SECOND)
    expect(session.snapshot().timeUp).toBe('grace')
    expect(missing(session)).toEqual([[1, 'offline']])
    expect(await session.submit()).toBe(true)
    expect(server.state).toBe('finished')
    expect(session.snapshot().unsent.size).toBe(1)
  })

  it('offline, but back within the minute: the last answers are in', async () => {
    const server = new QuizServer(start(), 'grace')
    const session = open(server)
    await wait(30 * SECOND)
    onlineManager.setOnline(false)
    session.setDraft(1, text('offline'))
    await wait(50 * SECOND)
    onlineManager.setOnline(true)
    await wait(5 * SECOND)
    expect(server.text(1)).toBe('offline')
    expect(session.snapshot()).toMatchObject({ timeUp: 'grace', save: { kind: 'saved' } })
    expect(session.snapshot().unsent.size).toBe(0)
  })

  it('offline: never says all was submitted when Campus Virtual handed it in without the last answers', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    onlineManager.setOnline(false)
    session.setDraft(1, text('offline'))
    await wait(70 * SECOND)
    server.state = 'finished'
    onlineManager.setOnline(true)
    await wait(5 * SECOND)
    expect(session.snapshot().result?.state).toBe('finished')
    expect(missing(session)).toEqual([[1, 'offline']])
  })

  it('waits for Campus Virtual to be connected again, says so, and then hands in', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    const { finish } = server.api
    server.api.finish = () =>
      Promise.reject(new ApiError(409, { type: 'campus-virtual-reconnect' }))
    await wait(55 * SECOND)
    session.setDraft(1, text('last'))
    await wait(10 * SECOND)
    expect(session.snapshot().timeUp).toBe('reconnect')
    server.api.finish = finish
    await wait(15 * SECOND)
    expect(session.snapshot().timeUp).toBe('auto')
    expect([server.state, server.text(1)]).toEqual(['finished', 'last'])
  })

  it('never calls an answer submitted that nobody says is in', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    const { finish } = server.api
    // An API from before `leftOut`.
    server.api.finish = async (body) => {
      const finished = { ...(await finish(body)) } as Partial<CvQuizFinish>
      delete finished.leftOut
      return finished as CvQuizFinish
    }
    await wait(55 * SECOND)
    session.setDraft(1, text('last'))
    await wait(10 * SECOND)
    expect(missing(session)).toEqual([[1, 'last']])
  })

  it('knows after a lost answer that the grace period has the last answers', async () => {
    const server = new QuizServer(start(), 'grace')
    const session = open(server)
    await wait(55 * SECOND)
    session.setDraft(1, text('last'))
    server.fault('finish', 'lost')
    await wait(20 * SECOND)
    expect([server.state, server.text(1)]).toEqual(['overdue', 'last'])
    expect(session.snapshot().timeUp).toBe('grace')
    expect(missing(session)).toEqual([])
  })

  it('goes on when the teacher gave more time meanwhile', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    server.endsAt = Date.now() + 600 * SECOND
    await wait(65 * SECOND)
    expect(session.snapshot().timeUp).toBeNull()
    session.setDraft(1, text('more time'))
    await wait(5 * SECOND)
    expect(server.text(1)).toBe('more time')
    await wait(550 * SECOND)
    expect(session.snapshot().timeUp).toBe('auto')
  })
})

describe('the end with other devices', () => {
  it('says that it is submitting only when it is', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    const said: unknown[] = []
    session.subscribe(() => {
      const { timeUp } = session.snapshot()
      const now = [timeUp, server.calls.includes('finish')]
      if (timeUp !== null && said.at(-1) !== timeUp) said.push(timeUp)
      if (timeUp === 'soon') expect(now[1]).toBe(false)
    })
    server.slow.finish = [SECOND, 0]
    await wait(80 * SECOND)
    expect(said).toEqual(['soon', 'ending', 'auto'])
  })

  it('without a connection says so at once, also with nothing to send', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    await wait(50 * SECOND)
    onlineManager.setOnline(false)
    server.fault('quiz', 'gateway')
    await wait(12 * SECOND)
    expect(session.snapshot().timeUp).toBe('offline')
  })

  /** When the attempt was handed in, in seconds after its end. */
  async function handedInAfter(server: QuizServer, end: number) {
    while (!server.calls.includes('finish') && Date.now() < end + 60 * SECOND) await wait(100)
    return (Date.now() - end) / SECOND
  }

  it.each([
    ['autosubmit', 10, 14.2],
    ['abandon', 3, 4.2],
  ] as const)('a browser with nothing to send lets them go first (%s)', async (rule, from, to) => {
    const end = start()
    const server = new QuizServer(end, rule)
    const session = open(server)
    session.setDraft(1, text('saved long before'))
    const after = await handedInAfter(server, end)
    expect(after).toBeGreaterThanOrEqual(from)
    expect(after).toBeLessThanOrEqual(to)
    await wait(SECOND)
    expect([server.state, session.snapshot().timeUp]).toEqual(['finished', 'auto'])
  })

  it('one that has something to send goes at once, and so does one that is left meanwhile', async () => {
    const end = start()
    const server = new QuizServer(end)
    const session = open(server)
    await wait(57 * SECOND)
    session.setDraft(1, text('last'))
    expect(await handedInAfter(server, end)).toBeLessThan(0.5)
    session.close()

    const later = start()
    const other = new QuizServer(later)
    open(other)
    await wait(62 * SECOND)
    expect(other.calls).not.toContain('finish')
    window.dispatchEvent(new Event('pagehide'))
    await wait(0)
    expect(other.calls).toContain('finish')
  })

  it('the last answers from the phone still get in, and the laptop doesn’t miss them', async () => {
    const end = start()
    const server = new QuizServer(end)
    const laptop = open(server)
    await wait(61 * SECOND)
    const answer = {
      slot: 1,
      sequenceCheck: 1,
      text: 'phone',
      typedAt: new Date(end - SECOND).toISOString(),
    }
    const body = { confirm: false, timeUp: true, answers: [answer], filesKept: [] }
    expect(await server.api.finish(body as never)).toMatchObject({ state: 'finished', leftOut: [] })
    await wait(15 * SECOND)
    expect(server.text(1)).toBe('phone')
    expect(laptop.snapshot()).toMatchObject({ result: { state: 'finished' }, unsent: new Map() })
  })

  it('more time from the teacher is noticed during the wait', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    await wait(58 * SECOND)
    server.endsAt = Date.now() + 600 * SECOND
    await wait(3 * SECOND)
    expect(session.snapshot().timeUp).toBeNull()
    expect(server.calls).not.toContain('finish')
  })
})

describe('a device that slept, or whose clock was changed', () => {
  /** The time goes on, but no timer does. */
  const sleep = (ms: number) => vi.setSystemTime(Date.now() + ms)
  const lookAgain = () => document.dispatchEvent(new Event('visibilitychange'))

  it('hands in at the end when it woke just before it, with what is typed then', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    await wait(5 * SECOND)
    sleep(30 * SECOND)
    lookAgain()
    await wait(23 * SECOND)
    session.setDraft(1, text('after waking'))
    await wait(4 * SECOND)
    expect([server.state, server.text(1)]).toEqual(['finished', 'after waking'])
  })

  it('keeps the newest words when the time it asks for comes back slowly', async () => {
    const server = new QuizServer(Date.now() + 600 * SECOND)
    const session = open(server)
    session.setDraft(1, text('old'))
    await wait(5 * SECOND)
    onlineManager.setOnline(false)
    session.setDraft(1, text('old and new'))
    await wait(5 * SECOND)
    sleep(60 * SECOND)
    // Asked before the save, answered after it.
    server.slow.readPage = [0, 5 * SECOND]
    server.slow.save = [SECOND, 0]
    onlineManager.setOnline(true)
    await wait(10 * SECOND)
    expect([server.text(1), shown(session, 1)]).toEqual(['old and new', 'old and new'])
  })

  it('hands in on time when nobody touched it since it woke, and nothing said that it did', async () => {
    const server = new QuizServer(start(), 'abandon')
    open(server)
    await wait(5 * SECOND)
    sleep(40 * SECOND)
    await wait(20 * SECOND)
    expect(server.state).toBe('finished')
  })

  it('hands in at once when it woke after it', async () => {
    const server = new QuizServer(start(), 'abandon')
    const session = open(server)
    onlineManager.setOnline(false)
    session.setDraft(1, text('before the sleep'))
    await wait(5 * SECOND)
    sleep(65 * SECOND)
    onlineManager.setOnline(true)
    await wait(2 * SECOND)
    expect([server.state, server.text(1)]).toEqual(['finished', 'before the sleep'])
  })

  it.each([
    ['forward', 10 * 60 * SECOND],
    ['back', -10 * 60 * SECOND],
  ])('goes on saving, and ends on time, with its clock set %s', async (_, change) => {
    const server = new QuizServer(start())
    const session = open(server)
    await wait(5 * SECOND)
    // The server's clock is the test's: it doesn't move with this one.
    sleep(change)
    server.endsAt! += change
    server.ahead = -change
    session.setDraft(1, text('typed after'))
    await wait(6 * SECOND)
    expect(server.text(1)).toBe('typed after')
    expect(session.snapshot().timeUp).toBeNull()
    await wait(47 * SECOND)
    session.setDraft(1, text('the last word'))
    await wait(5 * SECOND)
    expect([server.state, server.text(1)]).toEqual(['finished', 'the last word'])
  })
})

describe('a quiz with a grace period', () => {
  const MINUTE = 60 * SECOND
  /** What the student read, in order. */
  function read(session: AttemptSession) {
    const said: unknown[] = []
    session.subscribe(() => {
      const { timeUp } = session.snapshot()
      if (timeUp !== null && said.at(-1) !== timeUp) said.push(timeUp)
    })
    return said
  }

  it('never says that it is submitting: only the student does', async () => {
    const server = new QuizServer(start(), 'grace')
    const session = open(server)
    const said = read(session)
    await wait(61 * SECOND)
    expect(said).toEqual(['grace'])
    await wait(15 * SECOND)
    expect([server.state, said]).toEqual(['overdue', ['grace']])
    expect(await session.submit()).toBe(true)
    expect(server.state).toBe('finished')
  })

  it('learns its end from the quiz when the attempt can’t be read as it begins', async () => {
    const server = new QuizServer(start(), 'grace')
    const session = open(server)
    const said = read(session)
    await wait(50 * SECOND)
    server.fault('readPage', 'gateway')
    await wait(40 * SECOND)
    expect(Date.parse(session.snapshot().attempt.graceEndsAt!)).toBe(server.graceEndsAt)
    await wait(12 * 60 * SECOND)
    expect(said).toEqual(['grace', 'graceEnds', 'asking', 'abandon'])
  })

  it('takes a Submit in which the last answers were still on their way', async () => {
    const server = new QuizServer(start(), 'grace')
    const session = open(server)
    await wait(59 * SECOND)
    session.setDraft(1, text('the last word'))
    await wait(500)
    expect(await session.submit()).toBe(true)
    expect([server.state, server.text(1)]).toEqual(['finished', 'the last word'])
  })

  it('isn’t over because the clock here was set forward', async () => {
    const server = new QuizServer(start(), 'grace')
    const session = open(server)
    await wait(80 * SECOND)
    vi.setSystemTime(Date.now() + 20 * MINUTE)
    server.graceEndsAt! += 20 * MINUTE
    server.ahead = -20 * MINUTE
    await wait(20 * SECOND)
    expect(session.snapshot().timeUp).toBe('grace')
    expect(await session.submit()).toBe(true)
  })

  it('takes Submit right after the end, without waiting for other devices', async () => {
    const server = new QuizServer(start(), 'grace')
    const session = open(server)
    await wait(61 * SECOND)
    expect(await session.submit()).toBe(true)
    expect([server.state, session.snapshot().result?.state]).toEqual(['finished', 'finished'])
  })

  it('takes a Submit pressed while the last answers are on their way', async () => {
    const server = new QuizServer(start(), 'grace')
    const session = open(server)
    await wait(58 * SECOND)
    session.setDraft(1, text('last'))
    server.slow.finish = [SECOND, SECOND]
    await wait(2.5 * SECOND)
    const submitted = session.submit()
    await wait(10 * SECOND)
    expect(await submitted).toBe(true)
    expect([server.state, server.text(1)]).toEqual(['finished', 'last'])
  })

  it('that runs out: asks Campus Virtual before it says that the attempt is over', async () => {
    const server = new QuizServer(start(), 'grace')
    const session = open(server)
    const said = read(session)
    await wait(11 * MINUTE + 5 * SECOND)
    expect(said).toEqual(['grace', 'graceEnds'])
    await wait(65 * SECOND)
    expect(said).toEqual(['grace', 'graceEnds', 'asking'])
    await wait(20 * SECOND)
    expect(said).toEqual(['grace', 'graceEnds', 'asking', 'abandon'])
    expect(session.isRunning).toBe(false)
  })

  it('that runs out: the attempt was submitted on the phone, or got more time', async () => {
    const server = new QuizServer(start(), 'grace')
    const session = open(server)
    await wait(10 * MINUTE)
    server.state = 'finished'
    await wait(MINUTE + 5 * SECOND)
    expect(session.snapshot()).toMatchObject({ result: { state: 'finished' } })

    const longer = new QuizServer(start(), 'grace')
    const other = open(longer)
    await wait(10 * MINUTE)
    longer.graceEndsAt! += 5 * MINUTE
    await wait(MINUTE + 5 * SECOND)
    expect(other.snapshot().timeUp).toBe('grace')
    expect(await other.submit()).toBe(true)
    expect(longer.state).toBe('finished')
  })
})

describe('a quiz that ends because it closes, and doesn’t say its rules once it is over', () => {
  it.each([
    ['autosubmit', 'autoSubmit', 10, 14.5],
    ['abandon', 'autoAbandon', 3, 4.5],
  ] as const)('is handed in as its rule was (%s)', async (rule, said, from, to) => {
    const end = start()
    const server = new QuizServer(end, rule)
    server.closes = true
    const session = open(server)
    await wait(from * SECOND + 60 * SECOND - 100)
    expect(server.calls).not.toContain('finish')
    await wait((to - from) * SECOND)
    expect([server.state, session.snapshot().timeUp]).toEqual(['finished', 'auto'])
    expect(session.snapshot().attempt.overdue).toBe(said)
  })

  it('leaves the student the whole grace period to submit', async () => {
    const server = new QuizServer(start(), 'grace')
    server.closes = true
    const session = open(server)
    await wait(80 * SECOND)
    expect(server.state).toBe('overdue')
    const { attempt } = session.snapshot()
    expect(attempt).toMatchObject({ state: 'overdue', overdue: 'gracePeriod' })
    await wait(9 * 60 * SECOND)
    expect(session.snapshot().timeUp).toBe('grace')
    expect(await session.submit()).toBe(true)
    expect(server.state).toBe('finished')
  })
})

describe('files and pages that change behind the student', () => {
  it('of two Nexts without a word, says that the last answer may not be in', async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    // The first one turned the page there, and nothing here knows.
    session.setDraft(1, text('first'))
    server.fault('next', 'lost')
    for (let i = 0; i < 2; i++) server.fault('readPage', 'gateway')
    await expect(session.moveOn()).rejects.toThrow()
    session.setDraft(1, text('second'))
    await wait(SECOND)
    server.fault('next', 'gateway')
    await session.moveOn().catch(() => undefined)
    await wait(90 * SECOND)
    expect(server.text(1)).toBe('first')
    expect(session.snapshot().page).toBe(1)
    expect(missing(session)).toEqual([[1, 'second']])
  })

  it('Next leaves only the page it was asked for', async () => {
    const server = new QuizServer(null, 'autosubmit', true)
    const session = open(server)
    await wait(SECOND)
    // The phone went on to the second page, and a save here finds that out.
    server.currentPage = 1
    session.setDraft(1, text('one'))
    await wait(5 * SECOND)
    expect(session.snapshot().page).toBe(1)
    await session.moveOn(0)
    expect([server.currentPage, session.snapshot().page]).toEqual([1, 1])
    await session.moveOn(1)
    expect(server.currentPage).toBe(2)
  })

  it('a file that the end came before has to be added again when there is more time', async () => {
    const server = new QuizServer(start())
    const session = open(server)
    await wait(53 * SECOND)
    await session.attach(1, [], [file('scan.pdf')]).catch(() => undefined)
    server.endsAt = Date.now() + 600 * SECOND
    await wait(10 * SECOND)
    expect(session.snapshot().timeUp).toBeNull()
    expect(session.snapshot().again).toEqual(new Map([[1, ['scan.pdf']]]))
    await session.attach(1, [], [file('scan.pdf')])
    expect([server.files(1), session.snapshot().again.size]).toEqual([['scan.pdf'], 0])
  })

  it('a photo that is in, but not shown, isn’t replaced by the next one', async () => {
    const server = new QuizServer()
    const session = open(server)
    server.fault('attach', 'written')
    server.fault('readPage', 'gateway')
    await expect(session.attach(1, [], [file('one.jpg')])).rejects.toMatchObject({ isShown: false })
    await expect(session.attach(1, [], [file('two.jpg')])).rejects.toMatchObject({ isShown: true })
    expect(server.files(1)).toEqual(['one.jpg'])
    const files = session.snapshot().questions.get(1)?.input?.essay?.files ?? []
    expect(files.map(({ name }) => name)).toEqual(['one.jpg'])
    await session.attach(1, ['one.jpg'], [file('two.jpg')])
    expect(server.files(1)).toEqual(['one.jpg', 'two.jpg'])
  })
})

describe('what is kept in this browser', () => {
  it("doesn't come back after signing out, from a save still on its way", async () => {
    const server = new QuizServer()
    const session = open(server)
    onlineManager.setOnline(false)
    session.setDraft(1, text('mine'))
    expect(localStorage.length).toBe(1)
    forgetKept()
    session.setDraft(1, text('mine too'))
    await wait(5 * SECOND)
    expect(localStorage.length).toBe(0)
  })
})
