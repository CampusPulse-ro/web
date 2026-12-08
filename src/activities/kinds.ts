import type { IconName } from '../components/Icon'

/**
 * Campus Virtual's activity kinds (Moodle module names) the app names and draws; any other is
 * `other`. The audit of UPT's Campus Virtual lists which are used (`courses-ux/03` §3.11).
 */
export const activityKinds = [
  'assign',
  'quiz',
  'forum',
  'choice',
  'choicegroup',
  'feedback',
  'questionnaire',
  'attendance',
  'lesson',
  'workshop',
  'data',
  'glossary',
  'wiki',
  'scorm',
  'h5pactivity',
  'lti',
  'bigbluebuttonbn',
  'resource',
  'folder',
  'page',
  'url',
  'book',
  'label',
] as const

export type ActivityKind = (typeof activityKinds)[number] | 'other'

/** The course's material, which the app shows itself (a file, a folder, a page, a link, a book):
 * nothing is due there. */
export const materialKinds = new Set<ActivityKind>([
  'resource',
  'folder',
  'page',
  'url',
  'book',
  'label',
])

export function kindOf(module: string): ActivityKind {
  return (activityKinds as readonly string[]).includes(module) ? (module as ActivityKind) : 'other'
}

export const KIND_ICON: Record<ActivityKind, IconName> = {
  assign: 'assignment',
  quiz: 'quiz',
  forum: 'forum',
  choice: 'ballot',
  choicegroup: 'groups',
  feedback: 'rateReview',
  questionnaire: 'rateReview',
  attendance: 'howToReg',
  lesson: 'school',
  workshop: 'groups',
  data: 'extension',
  glossary: 'menuBook',
  wiki: 'menuBook',
  scorm: 'extension',
  h5pactivity: 'extension',
  lti: 'extension',
  bigbluebuttonbn: 'coPresent',
  resource: 'description',
  folder: 'folder',
  page: 'article',
  url: 'link',
  book: 'autoStories',
  label: 'article',
  other: 'event',
}

/** What a deadline's date means, by Moodle's event type: due, closes, opens, expected done. */
export type EventWord = 'due' | 'close' | 'open' | 'expectcompletionon' | 'other'

export function eventWordOf(eventType: string): EventWord {
  return eventType === 'due' ||
    eventType === 'close' ||
    eventType === 'open' ||
    eventType === 'expectcompletionon'
    ? eventType
    : 'other'
}

/** What a Campus Virtual date (its `kind`: Moodle's `dataid`) means, as the event words name it. */
const DATE_EVENT: Record<string, EventWord> = {
  timeopen: 'open',
  allowsubmissionsfromdate: 'open',
  opendate: 'open',
  timeavailablefrom: 'open',
  timeclose: 'close',
  cutoffdate: 'close',
  closedate: 'close',
  timeavailableto: 'close',
  duedate: 'due',
  timedue: 'due',
  deadline: 'due',
  completionexpected: 'expectcompletionon',
}

/**
 * The date an activity's panel shows for it, from its own dates (off the timeline), and what it
 * means: an opening still ahead first (nothing can be done before it), else the due date, else the
 * closing, else the opening that passed. "Opens in 14 days", never "Due" for an opening.
 */
export function mainDate(
  dates: { at: string; kind?: string | null }[],
  now = Date.now(),
): { at: string; eventType: EventWord } | null {
  const of = (event: EventWord) =>
    dates
      .filter((date) => (DATE_EVENT[date.kind ?? ''] ?? 'other') === event)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0]
  const opens = of('open')
  const ahead = opens && Date.parse(opens.at) > now ? opens : undefined
  const date = ahead ?? of('due') ?? of('close') ?? opens ?? of('expectcompletionon') ?? of('other')
  return date ? { at: date.at, eventType: DATE_EVENT[date.kind ?? ''] ?? 'other' } : null
}
