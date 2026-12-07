/**
 * What a panel shows, as a short string that fits in the address (`?open=`) and names one thing:
 * `cm:<cmid>`, a Campus Virtual activity by its course module id (as Moodle's own links),
 * `deadline:<id>`, one of the student's own deadlines, `grades:<courseId>`, a course's grades, or
 * `file:<fileId>`, a Campus Virtual file, `news` / `news:<courseId>`, the announcements of every
 * course or of one, `discussion:<id>`, a forum discussion, `conv:<id>`, a conversation, `dm:<userId>`,
 * the private conversation with a person (made by the first message), or `notifications`, the
 * inbox.
 */
export type PanelRef =
  | `cm:${number}`
  | `deadline:${string}`
  | `grades:${number}`
  | `file:${string}`
  | 'news'
  | `news:${number}`
  | `discussion:${number}`
  | `conv:${string}`
  | `dm:${string}`
  | 'notifications'

export type ParsedRef =
  | { kind: 'cm'; cmid: number }
  | { kind: 'deadline'; id: string }
  | { kind: 'grades'; courseId: number }
  | { kind: 'file'; fileId: string }
  | { kind: 'news'; courseId: number | null }
  | { kind: 'discussion'; id: number }
  | { kind: 'conv'; id: string }
  | { kind: 'dm'; userId: string }
  | { kind: 'notifications' }

export const cmRef = (cmid: number): PanelRef => `cm:${cmid}`
export const deadlineRef = (id: string): PanelRef => `deadline:${id}`
export const gradesRef = (courseId: number): PanelRef => `grades:${courseId}`
export const fileRef = (fileId: string): PanelRef => `file:${fileId}`
export const newsRef = (courseId: number | null = null): PanelRef =>
  courseId === null ? 'news' : `news:${courseId}`
export const discussionRef = (id: number): PanelRef => `discussion:${id}`
export const convRef = (id: string): PanelRef => `conv:${id}`
export const dmRef = (userId: string): PanelRef => `dm:${userId}`
export const notificationsRef: PanelRef = 'notifications'

/** A ref read from the address or storage, or null when it isn't one. */
export function parseRef(value: string): ParsedRef | null {
  const cm = /^cm:(\d{1,12})$/.exec(value)
  if (cm) return { kind: 'cm', cmid: Number(cm[1]) }
  const own = /^deadline:([0-9a-zA-Z-]{1,64})$/.exec(value)
  if (own) return { kind: 'deadline', id: own[1] }
  const grades = /^grades:(\d{1,12})$/.exec(value)
  if (grades) return { kind: 'grades', courseId: Number(grades[1]) }
  const file = /^file:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(value)
  if (file) return { kind: 'file', fileId: file[1].toLowerCase() }
  if (value === 'news') return { kind: 'news', courseId: null }
  if (value === 'notifications') return { kind: 'notifications' }
  const discussion = /^discussion:(\d{1,12})$/.exec(value)
  if (discussion) return { kind: 'discussion', id: Number(discussion[1]) }
  const conv = /^conv:(\d{1,12})$/.exec(value)
  if (conv) return { kind: 'conv', id: conv[1] }
  const dm = /^dm:(\d{1,12})$/.exec(value)
  if (dm) return { kind: 'dm', userId: dm[1] }
  const news = /^news:(\d{1,12})$/.exec(value)
  if (news) return { kind: 'news', courseId: Number(news[1]) }
  return null
}

export function isRef(value: string): value is PanelRef {
  return parseRef(value) !== null
}
