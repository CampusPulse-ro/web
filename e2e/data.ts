/** A made-up student and their semester. Nobody here exists. */
import type { components } from '../src/api/schema.d.ts'

type Schemas = components['schemas']

/** Tuesday 15 December 2026, 11:30 in Timișoara: between the course and the lab. */
export const NOW = new Date('2026-12-15T09:30:00Z')
const DAY = 86_400_000
const inDays = (days: number) => new Date(NOW.getTime() + days * DAY).toISOString()

export const me: Schemas['MeResponse'] = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'ana.test@example.com',
  displayName: 'Ana Test',
  identities: [
    { provider: 'email', email: 'ana.test@example.com', linkedAt: inDays(-60) },
    { provider: 'upt-microsoft', email: 'ana.test@student.example', linkedAt: inDays(-60) },
  ],
  uptLinked: true,
  emailIsUpt: false,
}

export const token: Schemas['TokenResponse'] = {
  accessToken: 'made-up',
  accessTokenExpiresAt: inDays(1),
  refreshToken: 'made-up',
  refreshTokenExpiresAt: inDays(30),
  isNew: false,
  user: me,
}

const studyGroup = {
  id: '00000000-0000-4000-8000-000000000002',
  programmeCode: 'CTI-EN',
  programmeName: 'Computers and Information Technology (English)',
  year: 4,
  series: '',
  label: '4.1',
}

export const settings: Schemas['StudentSettingsResponse'] = {
  studyGroup,
  noLongerOffered: false,
  fromAnotherSemester: false,
  chooseSubjects: false,
}

/** Before setup: no group yet. */
export const noSettings: Schemas['StudentSettingsResponse'] = { ...settings, studyGroup: null }

export const programmes: Schemas['ProgrammeResponse'][] = [
  {
    code: studyGroup.programmeCode,
    name: studyGroup.programmeName,
    years: [{ year: studyGroup.year, groups: [studyGroup] }],
  },
]

/** Fourteen teaching weeks from 28 September. */
export const semester: Schemas['SemesterResponse'] = {
  id: '00000000-0000-4000-8000-000000000003',
  academicYear: '2026-2027',
  number: 1,
  weeks: Array.from({ length: 14 }, (_, i) => ({
    number: i + 1,
    startsOn: new Date(Date.parse('2026-09-28') + i * 7 * DAY).toISOString().slice(0, 10),
  })),
  nonTeachingDays: [],
  breaks: [],
  today: '2026-12-15',
  todayWeek: 12,
}

/** The same with a break from Monday 14 December: classes start again on Monday 4 January. */
export const inBreak: Schemas['SemesterResponse'] = {
  ...semester,
  weeks: semester.weeks.map((week) =>
    week.number < 12
      ? week
      : { ...week, startsOn: ['2027-01-04', '2027-01-11', '2027-01-18'][week.number - 12] },
  ),
  breaks: [{ from: '2026-12-14', to: '2027-01-03', name: null }],
  todayWeek: null,
}

export const cls = (
  date: string,
  [startsAt, endsAt]: [string, string],
  short: string,
  kind: Schemas['OccurrenceResponse']['kinds'][number],
  room: string,
): Schemas['OccurrenceResponse'] => ({
  date,
  week: 12,
  startsAt: `${startsAt}:00`,
  endsAt: `${endsAt}:00`,
  subjectId: `00000000-0000-4000-8000-0000000000${short === 'DSA' ? '10' : '11'}`,
  subject: short === 'DSA' ? 'Distributed systems and algorithms' : 'Software testing and quality',
  shortName: short,
  campusVirtualUrl: `https://cv.upt.ro/course/view.php?id=${short === 'DSA' ? 3 : 4}`,
  kinds: [kind],
  room,
  roomLocation: null,
  teacher: 'T. Testescu',
  note: null,
  optional: false,
  slotId: `000000${short === 'DSA' ? '10' : '11'}-0000-4000-8000-${date.replaceAll('-', '')}${startsAt.replace(':', '')}`,
  offeredSlotId: null,
})

export const classes = [
  cls('2026-12-14', ['08:00', '10:00'], 'DSA', 'course', 'A101'),
  cls('2026-12-15', ['08:00', '10:00'], 'STQ', 'course', 'A204'),
  cls('2026-12-15', ['14:00', '16:00'], 'DSA', 'lab', 'B515'),
  cls('2026-12-16', ['10:00', '12:00'], 'STQ', 'lab', 'B418'),
]

export const timetable = (
  from: string,
  to: string,
  all = classes,
): Schemas['TimetableResponse'] => ({
  from,
  to,
  studyGroup,
  pickGroupAgain: false,
  chooseSubjects: false,
  occurrences: all.filter(({ date }) => date >= from && date <= to),
  notes: [],
})

export const ownDeadlines = (): Schemas['DeadlineResponse'][] => [
  {
    id: '00000000-0000-4000-8000-000000000020',
    title: 'Print the poster',
    course: 'DSA',
    dueAt: inDays(1),
    notes: null,
    done: false,
    createdAt: inDays(-3),
    updatedAt: inDays(-3),
  },
]

const dsa = {
  id: 3,
  shortName: 'S1-L-AC-CTIEN4-DSA',
  fullName: 'Distributed systems and algorithms',
}

/** A course's announcements, one a day. */
export const announcements = (
  count: number,
  hasOlder = false,
): Schemas['CampusVirtualAnnouncements'] => ({
  items: Array.from({ length: count }, (_, i) => ({
    discussionId: 700 + i,
    forumCmid: 80,
    courseId: dsa.id,
    courseName: dsa.fullName,
    subject: `News ${i + 1}`,
    excerpt: 'Bring your laptop.',
    authorName: 'Teodora Testescu',
    authorPhoto: null,
    postedAt: inDays(-i),
    modifiedAt: null,
    replies: 0,
    isNew: false,
    hasAttachments: false,
    pinned: false,
  })),
  courses: [{ courseId: dsa.id, shortName: dsa.shortName, fullName: dsa.fullName, newCount: 0 }],
  asOf: NOW.toISOString(),
  hasOlder,
})

export const cvDeadlines: Schemas['CampusVirtualDeadline'][] = [
  {
    id: 41,
    name: 'Lab 4 report is due',
    activityName: 'Lab 4 report',
    module: 'assign',
    cmid: 84,
    eventType: 'due',
    dueAt: inDays(3),
    overdue: false,
    url: 'https://cv.example/mod/assign/view.php?id=84',
    course: dsa,
    actionName: 'Add submission',
    extensionDue: null,
  },
]

const assignmentRules: Schemas['CampusVirtualAssignment'] = {
  id: 41,
  cmid: 84,
  courseId: 3,
  courseName: dsa.fullName,
  name: 'Lab 4 report',
  opensAt: null,
  dueAt: inDays(3),
  cutoffAt: null,
  drafts: false,
  statement: null,
  onlineText: { wordLimit: 50 },
  files: null,
  grading: 'points',
  maxGrade: 10,
  extensionDue: null,
  groupWork: false,
}
export const assignments = [assignmentRules]

/** The same, taking PDFs too. */
export const withFiles = {
  ...assignmentRules,
  files: { maxFiles: 3, maxBytes: 5_000_000, types: ['.pdf'], unknownTypes: false },
}

/** The assignment as Campus Virtual has it, with `text` handed in (or nothing yet). */
export const assignment = (
  text = '',
  textHasFormatting = false,
): Schemas['CampusVirtualAssignmentDetail'] => ({
  assignment: assignmentRules,
  submission: {
    status: text ? 'submitted' : 'none',
    canEdit: true,
    canSubmit: false,
    locked: false,
    graded: false,
    gradingStatus: 'notgraded',
    modifiedAt: text ? NOW.toISOString() : null,
    extensionDueAt: null,
    text,
    textHasEmbeddedFiles: false,
    textHasFormatting,
    files: [],
    group: null,
  },
  actions: { edit: true, submitForGrading: false, reason: null },
  feedback: null,
  gradeState: 'notGraded',
  previousAttempts: [],
})

/** The same as a group's, with what the group has handed in: to read only. */
export const groupAssignment = (
  text: string,
  waits: { waitingFor: number; submittedByYou: boolean },
): Schemas['CampusVirtualAssignmentDetail'] => {
  const detail = assignment(text)
  return {
    ...detail,
    assignment: { ...assignmentRules, groupWork: true },
    submission: {
      ...detail.submission,
      status: 'draft',
      canEdit: false,
      group: { name: 'Team 3', isDefault: false, ...waits },
    },
    actions: { edit: false, submitForGrading: false, reason: 'needsCampusVirtual' },
  }
}

const course = (
  id: number,
  code: string,
  fullName: string,
): Schemas['CampusVirtualCourseSummary'] => ({
  id,
  shortName: `S1-L-AC-CTIEN4-${code}`,
  fullName,
  code: {
    academic: true,
    year: 4,
    semester: 1,
    level: 'L',
    faculty: 'AC',
    programme: 'CTIEN',
    subgroup: null,
    elective: false,
    code,
  },
  categoryName: 'L-AC-CTIEN-4',
  startDate: inDays(-75),
  access: 'active',
  staff: ['Teodora Testescu'],
  progress: 40,
  nextDueAt: null,
  dueCount: 1,
  newCount: 0,
  cvUrl: `https://cv.example/course/view.php?id=${id}`,
})

export const courses: Schemas['CampusVirtualCourseList'] = {
  academicYear: '2026-2027',
  semester: 1,
  studentYear: 4,
  groups: [
    {
      kind: 'yourYear',
      year: 4,
      semester: 1,
      semesterState: 'current',
      academicYear: null,
      courses: [course(3, 'DSA', dsa.fullName), course(4, 'STQ', 'Software testing and quality')],
    },
  ],
}

export const teacher: Schemas['ChatPersonDetail'] = {
  person: {
    channel: 'campusVirtual',
    id: '5',
    fullName: 'Teodora Testescu',
    photo: null,
    online: false,
    isContact: false,
    blocked: false,
    canMessage: true,
    requiresContact: false,
    contactRequestSent: false,
    contactRequestReceived: false,
    deleted: false,
    staffIn: ['DSA'],
  },
  email: null,
  emailSource: null,
  courses: [],
  conversationId: null,
  staffPages: [],
}

/** The conversation with the teacher, with these messages of the student's. */
export const chat = (texts: string[]): Schemas['ChatConversationDetail'] => {
  const messages = ['Good morning.', ...texts].map((text, i) => ({
    id: String(500 + i),
    authorId: i === 0 ? teacher.person.id : '9',
    own: i > 0,
    text,
    html: `<p>${text}</p>`,
    sentAt: NOW.toISOString(),
  }))
  return {
    conversation: {
      channel: 'campusVirtual',
      id: '71',
      kind: 'private',
      title: teacher.person.fullName,
      subtitle: null,
      photo: null,
      memberCount: 2,
      members: [teacher.person],
      lastMessage: messages[messages.length - 1],
      unread: 0,
      starred: false,
      muted: false,
      canSend: true,
    },
    messages,
    more: false,
  }
}

export const courseDetail = (id: number): Schemas['CampusVirtualCourseDetail'] => {
  const { shortName, fullName, code, categoryName, startDate, cvUrl } =
    courses.groups[0].courses.find((one) => one.id === id) ?? courses.groups[0].courses[0]
  return {
    ...{ id, shortName, fullName, code, categoryName, startDate, cvUrl },
    summaryHtml: '',
    image: null,
    staff: [
      {
        id: 5,
        fullName: 'Teodora Testescu',
        roles: ['lecture', 'lab'],
        canMessage: true,
        requiresContact: false,
        online: false,
        photo: null,
      },
    ],
    newsForumCmid: null,
  }
}

const item = (
  cmid: number,
  modName: string,
  name: string,
  part: Schemas['CampusVirtualItem']['part'],
): Schemas['CampusVirtualItem'] => ({
  cmid,
  modName,
  name,
  part,
  partSource: 'section',
  movedFrom: null,
  kindChip: null,
  available: true,
  restriction: null,
  isNew: false,
  done: null,
  dates: [],
  files: [],
  link: null,
  html: null,
  subsection: null,
  cvUrl: `https://cv.example/mod/${modName}/view.php?id=${cmid}`,
})

/** Twelve labs, so the page scrolls, with an assignment in the fourth. */
export const contents = (courseId: number): Schemas['CampusVirtualContents'] => ({
  courseId,
  mode: 'parts',
  parts: [{ part: 'lab', count: 13 }],
  sections: Array.from({ length: 12 }, (_, i) => ({
    id: courseId * 100 + i,
    number: i + 1,
    name: `Lab ${i + 1}`,
    summaryHtml: '',
    part: 'lab',
    partSource: 'section',
    retagged: false,
    isNew: false,
    items: [
      item(courseId * 100 + i, 'page', `Lab ${i + 1} guide`, 'lab'),
      ...(courseId === 3 && i === 3 ? [item(84, 'assign', 'Lab 4 report', 'lab')] : []),
    ],
  })),
  takenAt: NOW.toISOString(),
})

/** A sign-up for lab slots, open until tomorrow. */
export const labSlot: Schemas['CampusVirtualSignup'] = {
  cmid: 170,
  courseId: 3,
  courseName: dsa.fullName,
  kind: 'group',
  name: 'Pick your lab slot',
  opensAt: inDays(-1),
  closesAt: inDays(1),
  state: 'open',
  chosen: [],
  watched: false,
}

export const SURVEY = 203
export const survey = (
  latest: Schemas['CampusVirtualQuestionnaireLatest'] | null,
  closed: boolean,
): Schemas['CampusVirtualQuestionnaire'] => ({
  cmid: SURVEY,
  courseId: 3,
  name: 'Course evaluation',
  introHtml: '',
  canAnswer: !closed,
  notice: closed ? 'This questionnaire closed on 15 December 2026.' : null,
  inProgress: latest?.status === 'begun',
  submissions: [],
  cvUrl: 'https://cv.example/mod/questionnaire/view.php?id=203',
  latest,
})
const asked = (id: number, kind: 'yesNo' | 'text', html: string) =>
  ({
    id,
    number: String(id),
    kind,
    html,
    required: false,
    options:
      kind === 'text' ? [] : ['Yes', 'No'].map((value) => ({ value, html: value, other: false })),
    rows: [],
    columns: [],
    slider: null,
    answer: null,
    answerHasFormatting: false,
  }) satisfies Schemas['CampusVirtualQuestionnaireQuestion']
/** Two pages. The second is only for those who say "Yes" on the first. */
export const surveyPage = (
  page: number,
  end: boolean,
  asks = 'Did you go to the labs?',
): Schemas['CampusVirtualQuestionnairePage'] => ({
  cmid: SURVEY,
  page,
  hasPrevious: page > 1,
  hasNext: page === 1,
  notice: null,
  end,
  questions: end
    ? []
    : page === 1
      ? [asked(1, 'yesNo', asks)]
      : [asked(2, 'text', 'What was missing there?')],
})

export const ATTENDANCE = 161
export const attendance: Schemas['CampusVirtualAttendanceActivity'] = {
  cmid: ATTENDANCE,
  courseId: 3,
  name: 'Lab attendance',
  grade: null,
  cvUrl: 'https://cv.example/mod/attendance/view.php?id=161',
}
/** One session in progress, which the student can mark, or has. */
export const sessions = (present: boolean): Schemas['CampusVirtualAttendanceSessions'] => ({
  cmid: ATTENDANCE,
  sessions: [
    {
      id: 7,
      time: '10:00 - 12:00',
      startsAt: NOW.toISOString(),
      endsAt: new Date(NOW.getTime() + 7_200_000).toISOString(),
      group: null,
      status: present ? 'Present' : null,
      marking: present
        ? null
        : {
            passwordRequired: false,
            statuses: [
              { id: 1, name: 'Present' },
              { id: 2, name: 'Late' },
            ],
            someHiddenByTime: false,
            notices: [],
          },
    },
  ],
  summary: {
    takenSessions: null,
    takenPoints: null,
    takenMaxPoints: null,
    takenPercentage: null,
    allSessions: null,
    allPercentage: null,
    maxPossiblePoints: null,
    maxPoints: null,
    maxPossiblePercentage: null,
  },
  notices: [],
  recordedWhileOpening: false,
})

/** A file linked in a text: Campus Virtual gives no date for it. */
export const linkedFile = '5f0c0a52-0000-4000-8000-000000000042'
export const activity = (cmid: number): Schemas['CampusVirtualActivity'] => ({
  cmid,
  courseId: 3,
  modName:
    cmid === 84
      ? 'assign'
      : cmid === ATTENDANCE
        ? 'attendance'
        : cmid === SURVEY
          ? 'questionnaire'
          : cmid === 90
            ? 'quiz'
            : 'page',
  name:
    cmid === 84
      ? 'Lab 4 report'
      : cmid === ATTENDANCE
        ? 'Lab attendance'
        : cmid === SURVEY
          ? 'Course evaluation'
          : cmid === 90
            ? 'Lab quiz'
            : `Lab ${cmid - 299} guide`,
  available: true,
  restriction: null,
  dates: [],
  descriptionHtml: `<p>Two paragraphs about replication.</p><p><a href="/me/campus-virtual/files/${linkedFile}">rules.txt</a></p>`,
  pageHtml: cmid === 84 ? null : '<p>Install the tools first.</p>',
  files: [],
  link: null,
  cvUrl: `https://cv.example/mod/view.php?id=${cmid}`,
})

export const cvStatus: Schemas['CampusVirtualStatus'] = {
  status: 'connected',
  connected: true,
  moodleUser: { id: 8, username: 'ana.test', fullName: 'Ana Test' },
  connectedAt: inDays(-30),
  expiresAt: inDays(54),
  refusedAt: null,
}
/** Campus Virtual refused the access an hour ago, and the inbox says so. */
export const endedStatus: Schemas['CampusVirtualStatus'] = {
  ...cvStatus,
  status: 'reconnect',
  connected: false,
  expiresAt: null,
  refusedAt: new Date(NOW.getTime() - 3_600_000).toISOString(),
}
export const accessEnded: Schemas['NotificationItem'] = {
  id: '5f0c0a52-0000-4000-8000-000000000181',
  kind: 'campusVirtual',
  courseId: null,
  title: 'Campus Virtual access ended',
  body: 'Connect again to keep getting your grades and messages.',
  target: 'connect',
  createdAt: NOW.toISOString(),
  read: false,
}

export const subjectsNotice: Schemas['NotificationItem'] = {
  ...accessEnded,
  id: '5f0c0a52-0000-4000-8000-000000000187',
  title: 'Choose your subjects for semester 2',
  body: 'Semester 2 has optional subjects or lab times for you to pick.',
  target: 'subjects',
}
