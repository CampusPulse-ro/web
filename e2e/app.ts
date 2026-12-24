import { test as base, expect, type Page, type Route } from '@playwright/test'
import * as data from './data.ts'
import { MadeUpQuiz, type Finish } from './quiz.ts'
import { MadeUpSemesters } from './semesters.ts'

/** Where the built app asks (`VITE_API_BASE` of the build under test): nothing gets there. */
const API = process.env.VITE_API_BASE ?? 'https://campuspulse-api-stage.thorsp.net'

/** What isn't there (404). */
const NOT_THERE = Symbol('404')
/** The status of an answer that isn't 200. */
const STATUS = Symbol('status')
const refuse = (status: number, problem: object) => ({ ...problem, [STATUS]: status })
const statusOf = (answer: object) => (answer as { [STATUS]?: number })[STATUS] ?? 200
type Answer = object | null | typeof NOT_THERE
type Handler = (request: { path: string[]; query: URLSearchParams; body: () => unknown }) => Answer

/** The API as these tests need it: answers from `data.ts`, and what was written, in order. */
/** Where a file's link leads; a test that opens one answers it. */
export const FILE_LINK = `${API}/linked-file`
/** Where a picture's link leads, as the API gives it. */
const PICTURE_LINK = '/linked-picture'

export class MadeUpApi {
  deadlines = data.ownDeadlines()
  cvDeadlines = data.cvDeadlines
  /** Campus Virtual doesn't answer when it is asked for them. */
  timelineDown = false
  handedIn = ''
  /** What is handed in has formatting, which the app can't write. */
  formatted = false
  /** The API doesn't know the browser's session any more: it ran out, or the student ended it. */
  sessionEnded: false | 'refresh-invalid' | 'session-ended' = false
  me = data.me
  semester = data.semester
  classes = data.classes
  /** What the timetable says beside its classes. */
  timetableSays: Partial<ReturnType<typeof data.timetable>> = {}
  news: ReturnType<typeof data.announcements> = data.announcements(0)
  refreshes = 0
  /** Linking UPT asks for a code first, and Microsoft's answers that have run out since. */
  linkNeedsCode = false
  expiredTokens: string[] = []
  /** Unlinking UPT asks for a code first. */
  unlinkNeedsCode = false
  /** Whether the semester's timetable has been loaded, and the student has chosen a group. */
  timetableLoaded = true
  hasGroup = true
  /** What each semester needs, and whether the groups have subjects to choose. */
  readonly semesters = new MadeUpSemesters()
  offersSubjects = false
  signups: (typeof data.labSlot)[] = []
  /** What is different about the course's activities. */
  activity: Partial<ReturnType<typeof data.activity>> = {}
  /** The assignment takes PDFs too. */
  takesFiles = false
  /** Campus Virtual doesn't accept the student's access any more. */
  accessEnded = false
  /** The access the app gave the API. */
  access: string | null = null
  /** The student's latest answers to the questionnaire, and what happens to the next ones sent. */
  response: Parameters<typeof data.survey>[0] = null
  survey: 'open' | 'closes' | 'showsOthers' = 'open'
  /** The questionnaire's first question. */
  surveyAsks = 'Did you go to the labs?'
  private saysNo = false
  readonly quiz = new MadeUpQuiz()
  /** Marked in the session in progress. */
  present = false
  /** The assignment is a group's, and this is what the group has handed in. */
  groupText: string | null = null
  /** Who hasn't submitted it yet; the student counts among them until they have. */
  groupWaits = { waitingFor: 2, submittedByYou: true }
  /** Campus Virtual refuses the next hand-in, with these words. */
  refusal: string | null = null
  /** Someone hands this in the moment the student confirms: the write is refused. */
  overtakenBy: string | null = null
  /** The answer to the next hand-in never comes: it is saved, or it isn't. */
  answerLost: 'saved' | 'notSaved' | null = null
  /** Campus Virtual takes the next hand-in, and can't be read after it until this is false again. */
  unreadable = false
  /** What the student's writes said they were changing. */
  versions: string[] = []
  /** What the student has written to the teacher, and whether Campus Virtual takes the next one. */
  chat: string[] = []
  refusesMessage = false
  /** Every request that would change something ("POST /me/deadlines"). */
  readonly writes: string[] = []
  /** What the content security policy stopped: each is a failure. */
  stopped: string[] = []
  /** Requests no test expected: each is a failure. */
  readonly unexpected: string[] = []

  private readonly answers: Record<string, Handler> = {
    'POST /auth/email/start': () => ({ expiresInSeconds: 600, resendAfterSeconds: 60 }),
    'POST /auth/email/verify': () => data.token,
    'POST /auth/refresh': () => {
      this.refreshes++
      return { ...data.token, user: this.me }
    },
    'POST /auth/sign-out': () => null,
    // The first token is from before the API wrote the session in it.
    'POST /me/sessions/sign-out-others': () =>
      this.refreshes > 1 ? { signedOut: 2 } : refuse(409, { type: 'session-unknown' }),
    'GET /me': () => this.me,
    'PUT /me/language': ({ body }) => {
      this.me = { ...this.me, ...(body() as Pick<typeof data.me, 'language'>) }
      return null
    },
    'DELETE /me/identities/upt-microsoft': () =>
      this.unlinkNeedsCode
        ? refuse(409, { type: 'unlink-code-required', emailHint: 'a***@old.example' })
        : this.unlink(),
    'POST /me/identities/upt-microsoft': () =>
      this.linkNeedsCode
        ? refuse(409, { type: 'link-code-required', emailHint: 'a***@example.com' })
        : this.link(),
    'POST /me/identities/upt-microsoft/link/start': () => ({
      expiresInSeconds: 600,
      resendAfterSeconds: 60,
      emailHint: 'a***@example.com',
    }),
    'POST /me/identities/upt-microsoft/link/verify': ({ body }) => {
      const { accessToken, code } = body() as { accessToken: string; code: string }
      if (this.expiredTokens.includes(accessToken))
        return refuse(422, { type: 'microsoft-token-invalid' })
      return code === '123456' ? this.link() : refuse(400, { type: 'invalid-code' })
    },
    'POST /me/identities/upt-microsoft/unlink/start': () => ({
      expiresInSeconds: 600,
      resendAfterSeconds: 60,
      emailHint: 'a***@old.example',
    }),
    'POST /me/identities/upt-microsoft/unlink/verify': ({ body }) =>
      (body() as { code: string }).code === '123456'
        ? this.unlink()
        : refuse(400, { type: 'invalid-code' }),
    'GET /me/settings': () => (this.hasGroup ? this.semesters.settings : data.noSettings),
    'PUT /me/settings': ({ body }) => {
      this.hasGroup = true
      this.semesters.pickGroup((body() as { studyGroupId: string }).studyGroupId)
      return this.semesters.settings
    },
    'GET /me/subjects': () => this.semesters.subjects,
    'PUT /me/subjects/:id': ({ path, body }) => {
      this.semesters.chosen.set(path[2], (body() as { offeredSlotId: string }).offeredSlotId)
      return this.semesters.subjects.at(-1) ?? null
    },
    'DELETE /me/subjects/:id': ({ path }) => {
      this.semesters.chosen.delete(path[2])
      return null
    },
    'PUT /me/semesters/:id/subjects-answered': ({ path }) => {
      this.semesters.answer(path[2])
      return null
    },
    'GET /health/ready': () => ({ status: 'Healthy' }),
    'GET /me/reminders': () => ({ minutesBefore: 30 }),
    'GET /me/notification-settings': () => ({
      messages: true,
      grades: true,
      announcements: true,
      campusVirtual: true,
      reminders: true,
    }),
    'GET /semesters/current': () =>
      this.timetableLoaded
        ? this.semesters.firstIsOver
          ? this.semesters.second
          : this.semester
        : NOT_THERE,
    'GET /timetable/programmes': ({ query }) =>
      this.timetableLoaded ? this.semesters.programmes(query.get('semesterId')) : NOT_THERE,
    'GET /timetable/groups/:id/choices': ({ path }) =>
      this.offersSubjects ? this.semesters.choices(path[2]) : [],
    'GET /me/timetable': ({ query }) => ({
      ...data.timetable(query.get('from') ?? '', query.get('to') ?? '', this.classes),
      ...this.timetableSays,
    }),
    'GET /me/deadlines': () => this.deadlines,
    'POST /me/deadlines': ({ body }) => {
      const added = {
        ...data.ownDeadlines()[0],
        ...(body() as object),
        id: `00000000-0000-4000-8000-0000000001${this.deadlines.length}0`,
      }
      this.deadlines = [...this.deadlines, added]
      return added
    },
    'PATCH /me/deadlines/:id': ({ path, body }) => {
      this.deadlines = this.deadlines.map((deadline) =>
        deadline.id === path[2] ? { ...deadline, ...(body() as object) } : deadline,
      )
      return this.deadlines.find(({ id }) => id === path[2]) ?? null
    },
    'GET /me/campus-virtual': () => (this.accessEnded ? data.endedStatus : data.cvStatus),
    'PUT /me/campus-virtual': ({ body }) => {
      this.access = (body() as { token: string }).token
      this.accessEnded = false
      return data.cvStatus
    },
    'GET /me/notifications': () => ({
      items: [
        ...(this.accessEnded ? [data.accessEnded] : []),
        ...(this.semesters.notice ? [data.subjectsNotice] : []),
      ],
      unread: Number(this.accessEnded) + Number(this.semesters.notice),
      more: false,
    }),
    'POST /me/notifications/read': () => null,
    'GET /me/campus-virtual/unread': () => ({ messages: 0, notifications: 0, polledAt: null }),
    'GET /me/campus-virtual/deadlines': ({ query }) =>
      this.timelineDown
        ? refuse(502, { type: 'campus-virtual-unavailable' })
        : this.cvDeadlines.filter(
            ({ dueAt }) =>
              Date.parse(dueAt) >= Date.parse(query.get('from') ?? '') &&
              Date.parse(dueAt) <= Date.parse(query.get('to') ?? ''),
          ),
    'GET /me/campus-virtual/assignments': () =>
      this.groupText !== null
        ? [data.groupAssignment(this.groupText, this.groupWaits).assignment]
        : this.takesFiles
          ? [data.withFiles]
          : data.assignments,
    'GET /me/campus-virtual/courses': () => data.courses,
    'GET /me/campus-virtual/courses/:id': ({ path }) => data.courseDetail(Number(path[3])),
    'GET /me/campus-virtual/courses/:id/contents': ({ path }) => data.contents(Number(path[3])),
    'GET /me/campus-virtual/courses/:id/grades': ({ path }) => ({
      courseId: Number(path[3]),
      available: true,
      categories: [],
      courseTotal: null,
      takenAt: data.NOW.toISOString(),
    }),
    'POST /me/campus-virtual/courses/:id/visits': () => null,
    'GET /me/campus-virtual/announcements': () => this.news,
    'GET /me/campus-virtual/signups': () => ({
      items: this.signups,
      asOf: data.NOW.toISOString(),
    }),
    'GET /me/campus-virtual/conversations': () => ({
      conversations: [data.chat(this.chat).conversation],
      more: false,
      unread: { private: 0, group: 0, self: 0, starred: 0 },
    }),
    'GET /me/campus-virtual/contact-requests': () => [],
    'GET /me/campus-virtual/conversations/:id': () => data.chat(this.chat),
    'POST /me/campus-virtual/conversations/:id/messages': ({ body }) => {
      if (this.refusesMessage) {
        this.refusesMessage = false
        return refuse(422, { type: 'campus-virtual-write-refused', reasons: [] })
      }
      this.chat.push((body() as { text: string }).text)
      return data.chat(this.chat)
    },
    'GET /me/campus-virtual/activities/:cmid': ({ path }) => ({
      ...data.activity(Number(path[3])),
      ...this.activity,
    }),
    'POST /me/campus-virtual/files/links': ({ body }) => ({
      links: (body() as { fileIds: string[] }).fileIds.map((fileId) => ({
        fileId,
        url: PICTURE_LINK,
        expiresAt: new Date(data.NOW.getTime() + 86_400_000).toISOString(),
      })),
    }),
    'POST /me/campus-virtual/files/:id/link': () => ({
      url: FILE_LINK,
      expiresAt: new Date(data.NOW.getTime() + 86_400_000).toISOString(),
    }),
    'GET /me/campus-virtual/questionnaires/:cmid': () =>
      data.survey(this.response, this.survey === 'closes' && this.response !== null),
    'GET /me/campus-virtual/questionnaires/:cmid/pages/:page': ({ path }) =>
      data.surveyPage(Number(path[5]), path[5] === '2' && this.saysNo, this.surveyAsks),
    'POST /me/campus-virtual/questionnaires/:cmid/pages/:page': ({ path, body }) => {
      const { answers, move } = body() as { answers: { value: string }[]; move: string }
      if (path[5] === '1') this.saysNo = answers[0]?.value === 'No'
      return move === 'next' ? data.surveyPage(2, this.saysNo) : data.surveyPage(1, false)
    },
    'POST /me/campus-virtual/questionnaires/:cmid/submit': () => {
      const at = data.NOW.toISOString()
      if (this.survey === 'closes') {
        this.response = { id: null, status: 'begun', at }
        const detail = 'Nothing was sent. Closed on 15 December 2026.'
        return refuse(409, { type: 'campus-virtual-not-allowed', detail })
      }
      this.response = { id: 9, status: 'sent', at }
      return this.survey === 'showsOthers'
        ? refuse(502, { type: 'campus-virtual-written', differs: [2] })
        : data.survey(this.response, false)
    },
    'GET /me/campus-virtual/quizzes/:cmid': () => this.quiz.quiz,
    'POST /me/campus-virtual/quizzes/:cmid/attempts': () => this.quiz.start(),
    'GET /me/campus-virtual/quizzes/:cmid/attempts/:id': ({ query }) =>
      this.quiz.page(Number(query.get('page') ?? 0)),
    'PUT /me/campus-virtual/quizzes/:cmid/attempts/:id/answers': ({ body }) =>
      this.quiz.save((body() as { answers: [] }).answers),
    'GET /me/campus-virtual/quizzes/:cmid/attempts/:id/summary': () => this.quiz.summary,
    'POST /me/campus-virtual/quizzes/:cmid/attempts/:id/finish': ({ body }) =>
      this.quiz.finish(body() as Finish),
    'GET /me/campus-virtual/attendance/:cmid': () => data.attendance,
    'POST /me/campus-virtual/attendance/:cmid/sessions': () => data.sessions(this.present),
    'POST /me/campus-virtual/attendance/:cmid/sessions/:session': () => {
      this.present = true
      return data.sessions(true)
    },
    'GET /me/campus-virtual/people/:id': () => ({ ...data.teacher, conversationId: '71' }),
    'GET /me/campus-virtual/courses/:id/assignments/:assignment': () =>
      this.groupText === null
        ? data.assignment(this.handedIn, this.formatted)
        : data.groupAssignment(this.groupText, this.groupWaits),
    'GET /me/campus-virtual/courses/:id/assignments/:assignment/comments': () => ({
      available: this.groupText !== null,
      canPost: this.groupText !== null,
      comments: [],
    }),
    'PUT /me/campus-virtual/courses/:id/assignments/:assignment/submission': ({ body }) => {
      const field = (name: string) =>
        new RegExp(`name="${name}"\r\n\r\n([^\r]*)`).exec(String(body()))?.[1] ?? ''
      this.versions.push(field('modifiedAt'))
      this.handedIn = field('text')
      return data.assignment(this.handedIn, this.formatted)
    },
  }

  /** UPT isn't linked. */
  withoutUpt() {
    this.unlink()
  }

  private link() {
    this.me = data.me
    return this.me
  }

  private unlink() {
    this.me = {
      ...this.me,
      uptLinked: false,
      identities: this.me.identities.filter(({ provider }) => provider !== 'upt-microsoft'),
    }
    return null
  }

  async answer(route: Route) {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.split('/').filter(Boolean)
    const key = Object.keys(this.answers).find((pattern) => {
      const [method, template] = pattern.split(' ')
      const parts = template.split('/').filter(Boolean)
      return (
        method === request.method() &&
        parts.length === path.length &&
        parts.every((part, i) => part.startsWith(':') || part === path[i])
      )
    })
    const what = `${request.method()} ${url.pathname}`
    // Reading marks nothing: a course page only says it was opened.
    if (request.method() !== 'GET' && !/^\/auth\/|\/visits$|\/links?$/.test(url.pathname))
      this.writes.push(what)
    if (!key) this.unexpected.push(what)
    const body = () => {
      const text = request.postData() ?? ''
      return text.startsWith('{') ? (JSON.parse(text) as unknown) : text
    }
    if (this.sessionEnded && url.pathname === '/auth/refresh')
      return route.fulfill({
        status: 401,
        headers: { 'access-control-allow-origin': '*' },
        json: { type: this.sessionEnded, status: 401 },
      })
    if (this.accessEnded && /^\/me\/campus-virtual\/(?!unread$)/.test(url.pathname))
      return route.fulfill({
        status: 409,
        headers: { 'access-control-allow-origin': '*' },
        json: { type: 'campus-virtual-reconnect', status: 409 },
      })
    const writes = /\/submission$|\/sessions\/\d+$/.test(url.pathname)
    if (writes && this.answerLost !== null) {
      if (this.answerLost === 'saved' && key)
        this.answers[key]({ path, query: url.searchParams, body })
      this.answerLost = null
      return route.fulfill({ status: 502, headers: { 'access-control-allow-origin': '*' } })
    }
    if (this.unreadable && (writes || /\/assignments\/\d+$/.test(url.pathname))) {
      if (writes && key) this.answers[key]({ path, query: url.searchParams, body })
      const type = writes ? 'campus-virtual-written' : 'campus-virtual-unavailable'
      return route.fulfill({
        status: 502,
        headers: { 'access-control-allow-origin': '*' },
        json: { type, status: 502 },
      })
    }
    const overtaken = writes && this.overtakenBy !== null
    const refused = overtaken || (writes && this.refusal !== null)
    const answer = refused
      ? overtaken
        ? { type: 'campus-virtual-submission-changed' }
        : { type: 'campus-virtual-write-refused', reasons: [this.refusal] }
      : key
        ? this.answers[key]({ path, query: url.searchParams, body })
        : null
    if (overtaken) {
      this.handedIn = this.overtakenBy ?? ''
      this.overtakenBy = null
    } else if (refused) this.refusal = null
    await route.fulfill({
      // An unknown request fails loudly, not as something that just isn't there.
      status: !key
        ? 501
        : refused
          ? 409
          : answer === NOT_THERE
            ? 404
            : answer === null
              ? 204
              : statusOf(answer),
      headers: { 'access-control-allow-origin': '*' },
      ...(answer === null || answer === NOT_THERE ? {} : { json: answer }),
    })
  }
}

/** Opens `address` as the student, whose session this browser kept. */
export async function openSignedIn(page: Page, address: string) {
  await page.addInitScript(
    (session) => {
      // A frame without our origin has no storage.
      if ((globalThis as { origin?: string }).origin === 'null') return
      // Once: a page loaded anew after signing out stays signed out.
      if (sessionStorage.getItem('test.signedIn')) return
      sessionStorage.setItem('test.signedIn', 'true')
      localStorage.setItem('campuspulse.session', JSON.stringify(session))
    },
    { refreshToken: 'made-up', userId: data.me.id },
  )
  await page.goto(address)
}

export const test = base.extend<{ api: MadeUpApi }>({
  api: [
    async ({ page }, use) => {
      const api = new MadeUpApi()
      const errors: string[] = []
      page.on('pageerror', ({ message }) => {
        // A size that changed while sizes were being told, told again a frame later: Safari's notice, no error.
        if (!message.startsWith('ResizeObserver loop')) errors.push(message)
      })
      // `vite preview` enforces the build's policy: nothing of the app's may be stopped by it.
      page.on('console', (message) => {
        if (/content.security.policy/i.test(message.text())) api.stopped.push(message.text())
      })
      await page.clock.setFixedTime(data.NOW)
      await page.route(`${API}/**`, (route) => api.answer(route))
      await use(api)
      expect(api.unexpected, 'requests these tests have no answer for').toEqual([])
      expect(errors, 'errors on the page').toEqual([])
      expect(api.stopped, 'stopped by the policy').toEqual([])
    },
    { auto: true },
  ],
})
export { expect }
