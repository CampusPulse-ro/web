/**
 * What the student would lose by signing out now: work that isn't on Campus Virtual yet, which only
 * this browser has. A chosen sign-out removes it (`onDevice.ts`), so it names it and asks first.
 */
import type { CvAssignment } from '../api/useCampusVirtualActivities'
import { queryClient } from '../api/queryClient'
import { notHandedIn } from '../activities/assign/staging'
import { startedPosts } from '../activities/forum/drafts'
import { runningQuiz } from '../activities/quiz/running'
import { startedMessages } from '../messages/drafts'
import { waitingMessages } from '../messages/outbox'

export interface Unsent {
  /** The name of the quiz that is running. */
  quiz: string | null
  /** The assignments with work not handed in; null: one whose name isn't known here. */
  handIns: (string | null)[]
  /** Messages being sent, or not sent. */
  messages: number
  /** Messages and posts that were started. */
  drafts: number
}

/** Longer than this browser needs to look; a sign-out never hangs on it. */
const LOOK_FOR_MS = 1000

/** An assignment's name, from the lists already read (the student's all, or one course's). */
function nameOf(cmid: number): string | null {
  for (const [, list] of queryClient.getQueriesData<CvAssignment[]>({
    queryKey: ['campusVirtual', 'assignments'],
  })) {
    const found = Array.isArray(list) && list.find((item) => item.cmid === cmid)
    if (found) return found.name
  }
  return null
}

/** What would be lost, or null when there is nothing. */
export async function unsentWork(): Promise<Unsent | null> {
  const cmids = await Promise.race([
    notHandedIn(),
    new Promise<number[]>((resolve) => setTimeout(resolve, LOOK_FOR_MS, [])),
  ])
  const work: Unsent = {
    quiz: runningQuiz()?.name ?? null,
    handIns: cmids.map(nameOf),
    messages: waitingMessages(),
    drafts: startedMessages() + startedPosts(),
  }
  return work.quiz !== null || work.handIns.length || work.messages || work.drafts ? work : null
}
