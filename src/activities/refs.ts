/**
 * What a panel shows, as a short string that fits in the address (`?open=`) and names one thing:
 * `cm:<cmid>`, a Campus Virtual activity by its course module id (as Moodle's own links),
 * `deadline:<id>`, one of the student's own deadlines, or `grades:<courseId>`, a course's grades.
 * Files, conversations and people get their own prefixes when they come.
 */
export type PanelRef = `cm:${number}` | `deadline:${string}` | `grades:${number}`

export type ParsedRef =
  | { kind: 'cm'; cmid: number }
  | { kind: 'deadline'; id: string }
  | { kind: 'grades'; courseId: number }

export const cmRef = (cmid: number): PanelRef => `cm:${cmid}`
export const deadlineRef = (id: string): PanelRef => `deadline:${id}`
export const gradesRef = (courseId: number): PanelRef => `grades:${courseId}`

/** A ref read from the address or storage, or null when it isn't one. */
export function parseRef(value: string): ParsedRef | null {
  const cm = /^cm:(\d{1,12})$/.exec(value)
  if (cm) return { kind: 'cm', cmid: Number(cm[1]) }
  const own = /^deadline:([0-9a-zA-Z-]{1,64})$/.exec(value)
  if (own) return { kind: 'deadline', id: own[1] }
  const grades = /^grades:(\d{1,12})$/.exec(value)
  if (grades) return { kind: 'grades', courseId: Number(grades[1]) }
  return null
}

export function isRef(value: string): value is PanelRef {
  return parseRef(value) !== null
}
