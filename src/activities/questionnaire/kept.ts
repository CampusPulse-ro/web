/**
 * A page's answers from the moment they are sent until it is known that they arrived. The API takes a
 * saved page's answers out before it sends the new ones (api #198), so after a failure this browser may
 * have the only copy. Removed at sign-out, which names them first (`auth/unsent.ts`).
 */
import type { CvQuestionnaire, CvQuestionnairePage } from '../../api/useCvQuestionnaires'
import type { Drafts } from './answers'

export interface Kept {
  /** The questionnaire's name. */
  name: string
  page: CvQuestionnairePage
  drafts: Drafts
  /** The student's latest response before the send. */
  before: CvQuestionnaire['latest']
}

const PREFIX = 'campuspulse.questionnaire.'

export function keepAnswers(cmid: number, kept: Kept) {
  try {
    localStorage.setItem(PREFIX + cmid, JSON.stringify(kept))
  } catch {
    // Storage blocked: they live as long as the page.
  }
}

export function keptAnswers(cmid: number): Kept | null {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + cmid) ?? 'null') as Kept | null
  } catch {
    return null
  }
}

export function forgetAnswers(cmid: number) {
  try {
    localStorage.removeItem(PREFIX + cmid)
  } catch {
    // Nothing was kept.
  }
}

/** The questionnaires with answers that weren't sent, by name. */
export function unsentQuestionnaires(): string[] {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(PREFIX))
      .flatMap((key) => keptAnswers(Number(key.slice(PREFIX.length)))?.name ?? [])
  } catch {
    return []
  }
}
