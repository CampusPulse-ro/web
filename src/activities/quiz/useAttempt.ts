import { useEffect, useState, useSyncExternalStore } from 'react'
import { refreshQuiz, type CvQuizPage, type CvQuizQuestion } from '../../api/useCvQuizzes'
import { attemptApi } from './attemptApi'
import { AttemptSession } from './session'

/** An attempt in progress, for its view: the session (`session.ts`) while the view is open. */
export function useAttempt(cmid: number, start: CvQuizPage) {
  const [session] = useState(() => new AttemptSession(start, attemptApi(cmid, start.attempt.id)))
  const state = useSyncExternalStore(session.subscribe, session.snapshot)
  const [loading, setLoading] = useState(false)

  // Leaving the view: the quiz panel reads its attempts again (the attempt keeps running while the
  // student is elsewhere in the app).
  useEffect(() => {
    const stop = session.start()
    return () => {
      stop(true)
      refreshQuiz(cmid)
    }
  }, [session, cmid])

  /** A page change, with its wait shown. */
  const turn = async (change: () => Promise<void>) => {
    setLoading(true)
    try {
      await change()
    } finally {
      setLoading(false)
    }
  }

  return {
    ...state,
    session,
    loading,
    onPage: (state.pageSlots.get(state.page) ?? [])
      .map((slot) => state.questions.get(slot))
      .filter((q): q is CvQuizQuestion => !!q),
    goTo: (page: number) => turn(() => session.goTo(page)),
    moveOn: () => turn(session.moveOn),
  }
}

export type AttemptView = ReturnType<typeof useAttempt>
