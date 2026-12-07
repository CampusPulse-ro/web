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
] as const

export type ActivityKind = (typeof activityKinds)[number] | 'other'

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
