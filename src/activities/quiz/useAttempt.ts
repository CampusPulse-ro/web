import { useEffect, useState, useSyncExternalStore } from 'react'
import { refreshQuiz, type CvQuizQuestion } from '../../api/useCvQuizzes'
import { leaveAttempt } from './keeping'
import type { AttemptSession } from './session'

/** An attempt's session (`keeping.ts`), for its view. */
export function useAttempt(cmid: number, session: AttemptSession) {
  const state = useSyncExternalStore(session.subscribe, session.snapshot)
  const [loading, setLoading] = useState(false)

  // Leaving the view: the attempt goes on, and the quiz panel reads its attempts again.
  useEffect(
    () => () => {
      leaveAttempt(cmid)
      refreshQuiz(cmid)
    },
    [cmid],
  )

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
    moveOn: (from: number) => turn(() => session.moveOn(from)),
  }
}

export type AttemptView = ReturnType<typeof useAttempt>
