import { onlineManager } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/client'
import {
  checkQuizQuestion,
  finishQuizAttempt,
  flagQuizQuestion,
  moveQuizForward,
  quizProblemOf,
  readQuizPage,
  readQuizSummary,
  refreshQuiz,
  saveQuizAnswers,
  saveQuizAttachments,
  tryQuizQuestionAgain,
  type CvQuizAttemptInfo,
  type CvQuizPage,
  type CvQuizQuestion,
  type CvQuizUpdate,
} from '../../api/useCvQuizzes'
import { fateOf } from '../../api/once'
import { answerOf, draftOf, type Draft } from './answers'

export type SaveState =
  | { kind: 'saved'; at: number | null }
  | { kind: 'saving' }
  | { kind: 'offline' }
  | { kind: 'failed' }

/** Answers not yet on Campus Virtual, kept on this device per attempt (removed at sign-out). */
const pendingKey = (attemptId: number) => `campuspulse.quiz.pending.${attemptId}`

function readPending(attemptId: number): Record<number, Draft> {
  try {
    return JSON.parse(localStorage.getItem(pendingKey(attemptId)) ?? '{}') as Record<number, Draft>
  } catch {
    return {}
  }
}

function writePending(attemptId: number, drafts: Record<number, Draft>) {
  try {
    if (Object.keys(drafts).length)
      localStorage.setItem(pendingKey(attemptId), JSON.stringify(drafts))
    else localStorage.removeItem(pendingKey(attemptId))
  } catch {
    // Storage blocked: the answers live as long as the page.
  }
}

/** Saves this long after the last change (§6.4 "Autosave"), and every minute while something waits. */
const SAVE_AFTER_MS = 3000
const SAVE_EVERY_MS = 60_000

/**
 * An attempt in progress (UX spec 06 §6.4): its pages as read, what the student has put in each
 * question (drafts), and the autosave that sends them: 3 s after the last change, on a page change,
 * when the window is hidden, every 60 s while anything waits; offline, kept on the device and sent
 * when back. A save that finds a question changed elsewhere reads it again (`changedElsewhere`).
 * The server's clock (`offset`) times the attempt, never the device's.
 */
export function useAttempt(cmid: number, start: CvQuizPage) {
  const attemptId = start.attempt.id
  const [attempt, setAttempt] = useState<CvQuizAttemptInfo>(start.attempt)
  const [page, setPage] = useState(start.page)
  const [nextPage, setNextPage] = useState<number | null>(start.nextPage)
  const [questions, setQuestions] = useState<Map<number, CvQuizQuestion>>(
    () => new Map(start.questions.map((q) => [q.slot, q])),
  )
  const [pageSlots, setPageSlots] = useState<Map<number, number[]>>(
    () => new Map([[start.page, start.questions.map((q) => q.slot)]]),
  )
  const [drafts, setDrafts] = useState<Map<number, Draft>>(() => {
    const kept = readPending(attemptId)
    return new Map(
      start.questions.map((q) => [q.slot, kept[q.slot] ?? draftOf(q)] as [number, Draft]),
    )
  })
  const [dirty, setDirty] = useState<Set<number>>(
    () => new Set(Object.keys(readPending(attemptId)).map(Number)),
  )
  const [save, setSave] = useState<SaveState>({ kind: 'saved', at: null })
  const [changedElsewhere, setChangedElsewhere] = useState(false)
  const [loading, setLoading] = useState(false)
  const [offset, setOffset] = useState(() => Date.parse(start.attempt.serverTime) - Date.now())

  // The latest values for callbacks that outlive a render (timers, listeners).
  const latest = useRef({ questions, drafts, dirty, page })
  useEffect(() => {
    latest.current = { questions, drafts, dirty, page }
  })
  const inFlight = useRef<Promise<boolean> | null>(null)
  /** Questions whose answer went out without a word back (`answerOf`). */
  const unheard = useRef(new Set<number>())
  const answersOf = useCallback(
    (asked: CvQuizQuestion[], all: Map<number, Draft>) =>
      asked.map((q) => answerOf(q, all.get(q.slot) ?? {}, unheard.current.has(q.slot))),
    [],
  )
  const sending = useCallback(async <T>(slots: number[], send: () => Promise<T>): Promise<T> => {
    const now = slots.filter((slot) => !unheard.current.has(slot))
    for (const slot of now) unheard.current.add(slot)
    try {
      const answer = await send()
      for (const slot of slots) unheard.current.delete(slot)
      return answer
    } catch (error) {
      if (fateOf(error) === 'not') for (const slot of now) unheard.current.delete(slot)
      throw error
    }
  }, [])

  const take = useCallback(
    (info: CvQuizAttemptInfo, read: CvQuizQuestion[], keepDrafts: boolean) => {
      setAttempt(info)
      setOffset(Date.parse(info.serverTime) - Date.now())
      // Seen at once by what runs next in the same action (Check right after a save needs the
      // question's new `savedAt`, or the API takes it for a change made elsewhere).
      const known = new Map(latest.current.questions)
      for (const q of read) known.set(q.slot, q)
      latest.current = { ...latest.current, questions: known }
      setQuestions((current) => {
        const next = new Map(current)
        for (const q of read) next.set(q.slot, q)
        return next
      })
      setDrafts((current) => {
        const next = new Map(current)
        for (const q of read)
          if (!keepDrafts || !latest.current.dirty.has(q.slot)) next.set(q.slot, draftOf(q))
        return next
      })
    },
    [],
  )

  const takePage = useCallback(
    (read: CvQuizPage) => {
      take(read.attempt, read.questions, true)
      setPage(read.page)
      setNextPage(read.nextPage)
      setPageSlots((current) =>
        new Map(current).set(
          read.page,
          read.questions.map((q) => q.slot),
        ),
      )
    },
    [take],
  )

  /** Sends every answer waiting; true when nothing waits any more. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) await inFlight.current
    const { dirty: waiting, drafts: all, questions: known } = latest.current
    const slots = [...waiting].filter((slot) => known.has(slot))
    if (slots.length === 0) return true
    if (!onlineManager.isOnline()) {
      setSave({ kind: 'offline' })
      return false
    }
    const sent = new Map(slots.map((slot) => [slot, all.get(slot)]))
    const answers = answersOf(
      slots.map((slot) => known.get(slot)!),
      all,
    )
    setSave({ kind: 'saving' })
    const run = (async () => {
      try {
        const update = await sending(slots, () => saveQuizAnswers(cmid, attemptId, answers))
        // Only what didn't change again while it was on its way is saved.
        setDirty((current) => {
          const next = new Set(current)
          for (const slot of slots)
            if (latest.current.drafts.get(slot) === sent.get(slot)) next.delete(slot)
          return next
        })
        take(update.attempt, update.questions, true)
        setSave({ kind: 'saved', at: Date.now() })
        return true
      } catch (error) {
        const problem = quizProblemOf(error)
        if (problem?.type === 'campus-virtual-quiz-changed') {
          // Saved elsewhere since: the latest answers win, shown again (§6.4 "Changed elsewhere").
          setChangedElsewhere(true)
          setDirty((current) => {
            const next = new Set(current)
            for (const slot of problem.slots) next.delete(slot)
            return next
          })
          const read = await readQuizPage(cmid, attemptId, latest.current.page).catch(() => null)
          if (read) take(read.attempt, read.questions, false)
          setSave({ kind: 'saved', at: Date.now() })
          return true
        }
        setSave({ kind: onlineManager.isOnline() ? 'failed' : 'offline' })
        return false
      }
    })()
    inFlight.current = run
    const done = await run
    inFlight.current = null
    return done
  }, [cmid, attemptId, take, answersOf, sending])

  // What waits is kept on the device, so a closed tab or a lost connection doesn't lose it.
  useEffect(() => {
    writePending(
      attemptId,
      Object.fromEntries([...dirty].map((slot) => [slot, drafts.get(slot) ?? {}])),
    )
  }, [attemptId, dirty, drafts])

  // 3 s after the last change.
  useEffect(() => {
    if (dirty.size === 0) return
    const timer = window.setTimeout(() => void flush(), SAVE_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [drafts, dirty, flush])

  // Every minute while something waits; when the window is hidden; when the connection is back.
  useEffect(() => {
    const every = window.setInterval(() => {
      if (latest.current.dirty.size) void flush()
    }, SAVE_EVERY_MS)
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush()
    }
    const onOnline = () => void flush()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('online', onOnline)
    return () => {
      window.clearInterval(every)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('online', onOnline)
    }
  }, [flush])

  const setDraft = useCallback((slot: number, draft: Draft) => {
    setDrafts((current) => new Map(current).set(slot, draft))
    setDirty((current) => new Set(current).add(slot))
  }, [])

  /** Free navigation: save, then read `target`. */
  const goTo = useCallback(
    async (target: number) => {
      setLoading(true)
      try {
        await flush()
        takePage(await readQuizPage(cmid, attemptId, target))
      } finally {
        setLoading(false)
      }
    },
    [cmid, attemptId, flush, takePage],
  )

  /** Sequential: submit this page and move on (there's no coming back). */
  const moveOn = useCallback(async () => {
    if (nextPage === null) return
    setLoading(true)
    try {
      const { questions: known, drafts: all, page: current } = latest.current
      const slots = pageSlots.get(current) ?? []
      const answers = answersOf(
        slots
          .map((slot) => known.get(slot))
          .filter((q): q is CvQuizQuestion => !!q && !!q.input && !q.input.readOnly),
        all,
      )
      const move = () => moveQuizForward(cmid, attemptId, nextPage, answers)
      takePage(await sending(slots, move))
      setDirty((current) => {
        const next = new Set(current)
        for (const slot of slots) next.delete(slot)
        return next
      })
    } finally {
      setLoading(false)
    }
  }, [cmid, attemptId, nextPage, pageSlots, takePage, answersOf, sending])

  const applyUpdate = useCallback(
    (update: CvQuizUpdate, slot: number) => {
      setDirty((current) => {
        const next = new Set(current)
        next.delete(slot)
        return next
      })
      take(update.attempt, update.questions, false)
    },
    [take],
  )

  /** Interactive behaviours: Check one question with what's in it now. */
  const check = useCallback(
    async (slot: number) => {
      const question = latest.current.questions.get(slot)
      if (!question) return
      await flush()
      const fresh = latest.current.questions.get(slot) ?? question
      try {
        applyUpdate(
          await checkQuizQuestion(
            cmid,
            attemptId,
            answerOf(fresh, latest.current.drafts.get(slot) ?? {}),
          ),
          slot,
        )
      } catch (error) {
        if (quizProblemOf(error)?.type !== 'campus-virtual-quiz-changed') throw error
        // Changed elsewhere meanwhile: the latest answers are shown, and nothing was checked.
        setChangedElsewhere(true)
        const read = await readQuizPage(cmid, attemptId, latest.current.page)
        take(read.attempt, read.questions, false)
      }
    },
    [cmid, attemptId, flush, applyUpdate, take],
  )

  const tryAgain = useCallback(
    async (slot: number) => {
      const question = latest.current.questions.get(slot)
      if (!question) return
      applyUpdate(await tryQuizQuestionAgain(cmid, attemptId, slot, question.sequenceCheck), slot)
    },
    [cmid, attemptId, applyUpdate],
  )

  const flag = useCallback(
    async (slot: number, flagged: boolean) => {
      // Shown at once; the answer from Campus Virtual settles it.
      setQuestions((current) => {
        const q = current.get(slot)
        return q ? new Map(current).set(slot, { ...q, flagged }) : current
      })
      try {
        const update = await flagQuizQuestion(cmid, attemptId, slot, flagged)
        take(update.attempt, update.questions, true)
      } catch {
        setQuestions((current) => {
          const q = current.get(slot)
          return q ? new Map(current).set(slot, { ...q, flagged: !flagged }) : current
        })
      }
    },
    [cmid, attemptId, take],
  )

  /** An essay's attachments: exactly `keep` and the new `files`, saved with its text. */
  const attach = useCallback(
    async (slot: number, keep: string[], files: File[]) => {
      const question = latest.current.questions.get(slot)
      if (!question) return
      await flush()
      const fresh = latest.current.questions.get(slot) ?? question
      const [answer] = answersOf([fresh], latest.current.drafts)
      const change = {
        sequenceCheck: fresh.sequenceCheck,
        text: answer.text ?? undefined,
        keep,
        files,
      }
      setSave({ kind: 'saving' })
      try {
        applyUpdate(
          await sending([slot], () => saveQuizAttachments(cmid, attemptId, slot, change)),
          slot,
        )
        setSave({ kind: 'saved', at: Date.now() })
      } catch (error) {
        // Not the answers' save line's to retry: the surface says the attachment failed.
        setSave({ kind: 'saved', at: null })
        throw error
      }
    },
    [cmid, attemptId, flush, applyUpdate, answersOf, sending],
  )

  const summary = useCallback(async () => {
    await flush()
    return readQuizSummary(cmid, attemptId)
  }, [cmid, attemptId, flush])

  /** Submits (after the two confirmations) or ends at time-up; what waits goes with it. */
  const finish = useCallback(
    async ({ timeUp }: { timeUp: boolean }) => {
      const { dirty: waiting, drafts: all, questions: known } = latest.current
      const answers = answersOf(
        [...waiting].map((slot) => known.get(slot)).filter((q): q is CvQuizQuestion => !!q),
        all,
      )
      const result = await finishQuizAttempt(cmid, attemptId, {
        confirm: !timeUp,
        timeUp,
        answers,
      })
      setDirty(new Set())
      writePending(attemptId, {})
      if (result.state === 'overdue') {
        // The grace period: read again for its end (and only Submit from here).
        const read = await readQuizPage(cmid, attemptId, latest.current.page).catch(() => null)
        if (read) take(read.attempt, read.questions, false)
        else setAttempt((current) => ({ ...current, state: 'overdue' }))
      } else setAttempt((current) => ({ ...current, state: result.state }))
      return result
    },
    [cmid, attemptId, take, answersOf],
  )

  // Leaving the attempt view: the quiz panel reads its attempts again, and what waits is sent now
  // (the attempt keeps running while the student is elsewhere in the app; it's kept on the device
  // too, if this send fails).
  const flushNow = useRef(flush)
  useEffect(() => {
    flushNow.current = flush
  })
  useEffect(
    () => () => {
      if (latest.current.dirty.size) void flushNow.current()
      refreshQuiz(cmid)
    },
    [cmid],
  )

  const slotsOnPage = pageSlots.get(page) ?? []
  return {
    attempt,
    page,
    nextPage,
    questions: slotsOnPage
      .map((slot) => questions.get(slot))
      .filter((q): q is CvQuizQuestion => !!q),
    drafts,
    dirty,
    save,
    loading,
    offset,
    changedElsewhere,
    dismissChanged: () => setChangedElsewhere(false),
    setDraft,
    flush,
    goTo,
    moveOn,
    check,
    tryAgain,
    flag,
    attach,
    summary,
    finish,
  }
}

export type AttemptState = ReturnType<typeof useAttempt>

/** Whether an error is a refusal because the attempt can't take this now (finished, grace period…). */
export function refusalOf(error: unknown): string | null {
  return error instanceof ApiError ? (quizProblemOf(error)?.refusal ?? null) : null
}
