import { useTranslation } from 'react-i18next'
import { shortCodeOf } from '../activities/courseLook'
import type { ChatConversation, ChatMessage, ChatPerson } from '../api/useCvChat'
import { campusDate, daysBetween, useDateTimeFormat } from '../i18n/format'

/** The other person of a private conversation (Moodle lists the others only). */
export const otherOf = (conversation: ChatConversation): ChatPerson | null =>
  conversation.kind === 'private' ? (conversation.members[0] ?? null) : null

/** "DSA, STQ": the student's courses a person teaches, by their short codes. */
export const staffCodes = (person: ChatPerson) =>
  person.staffIn.map((shortName) => shortCodeOf({ id: 0, shortName, fullName: shortName }))

/** A conversation's name: the person's, the group's, or "Notes to self". */
export function useConversationName() {
  const { t } = useTranslation()
  return (conversation: ChatConversation) =>
    conversation.kind === 'self' ? t('msg.notesToSelf') : conversation.title || t('msg.untitled')
}

/** What a row or a header says under the name: who they are to the student, or the group's size. */
export function useContextLine() {
  const { t } = useTranslation()
  return (conversation: ChatConversation): string | null => {
    if (conversation.kind === 'group') return t('msg.members', { count: conversation.memberCount })
    if (conversation.kind === 'self') return t('msg.selfShort')
    const other = otherOf(conversation)
    if (other?.staffIn.length) return t('msg.teaches', { courses: staffCodes(other).join(', ') })
    return conversation.subtitle ?? null
  }
}

/** The person's context alone (a person picker row, a header before the first message). */
export function usePersonLine() {
  const { t } = useTranslation()
  return (person: ChatPerson): string | null =>
    person.staffIn.length ? t('msg.teaches', { courses: staffCodes(person).join(', ') }) : null
}

/** "09:12" today, "Mon" this week, "8 Dec" before: a row's time. */
export function useRowTime() {
  const format = useDateTimeFormat()
  return (at: number, now: number) => {
    const days = daysBetween(campusDate(at), campusDate(now))
    if (days <= 0) return format.time(at)
    if (days < 7) return format.custom(at, { weekday: 'short' })
    return format.custom(at, { day: 'numeric', month: 'short' })
  }
}

/** "Today", "Yesterday", "Tue 8 Dec": a day divider. */
export function useDayLabel() {
  const { t } = useTranslation()
  const format = useDateTimeFormat()
  return (at: number, now: number) => {
    const days = daysBetween(campusDate(at), campusDate(now))
    if (days === 0) return t('msg.today')
    if (days === 1) return t('msg.yesterday')
    const sameYear = campusDate(at).slice(0, 4) === campusDate(now).slice(0, 4)
    return format.custom(at, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      ...(sameYear ? {} : { year: 'numeric' }),
    })
  }
}

/** Messages from one sender within 5 minutes of each other: one run, one time stamp. */
export interface Run {
  key: string
  own: boolean
  authorId: string
  messages: ChatMessage[]
}

export interface Day {
  key: string
  at: number
  runs: Run[]
}

const RUN_GAP_MS = 5 * 60_000

/** The messages by day (the campus's days), then by run. */
export function groupMessages(messages: ChatMessage[]): Day[] {
  const days: Day[] = []
  for (const message of messages) {
    const at = message.sentAt ? Date.parse(message.sentAt) : Date.now()
    const dayKey = campusDate(at)
    let day = days[days.length - 1]
    if (!day || day.key !== dayKey) {
      day = { key: dayKey, at, runs: [] }
      days.push(day)
    }
    const run = day.runs[day.runs.length - 1]
    const last = run?.messages[run.messages.length - 1]
    const lastAt = last?.sentAt ? Date.parse(last.sentAt) : at
    if (run && run.authorId === message.authorId && at - lastAt <= RUN_GAP_MS)
      run.messages.push(message)
    else
      day.runs.push({
        key: message.id,
        own: message.own,
        authorId: message.authorId,
        messages: [message],
      })
  }
  return days
}

/** The first of the last `unread` messages from others: where the New divider goes. */
export function firstUnread(messages: ChatMessage[], unread: number): string | null {
  if (unread <= 0) return null
  const theirs = messages.filter((message) => !message.own)
  return theirs[Math.max(0, theirs.length - unread)]?.id ?? null
}
