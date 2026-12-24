import type { components } from '../src/api/schema.d.ts'
import * as data from './data.ts'

type Schemas = components['schemas']

/** The coming semester, which doesn't have the student's group: series and all, it is another one. */
export const SEMESTER_2 = '00000000-0000-4000-8000-000000000004'
const studyGroup = data.settings.studyGroup!
const otherGroup = { ...studyGroup, id: '00000000-0000-4000-8000-000000000005', label: '3.1' }

const optional = (id: number, name: string, times: number): Schemas['ChoiceSubjectResponse'] => ({
  id: `00000000-0000-4000-8000-0000000002${id}0`,
  name,
  shortName: null,
  choice: 'optional',
  campusVirtualUrl: null,
  offers: Array.from({ length: times }, (_, i) => ({
    id: `00000000-0000-4000-8000-0000000002${id}${i + 1}`,
    weekday: i === 0 ? 'monday' : 'thursday',
    startsAt: '18:00:00',
    endsAt: '20:00:00',
    weeks: [],
    kinds: ['course'],
    room: 'B418',
  })),
})

/** What this semester and the coming one still need from the student. */
export class MadeUpSemesters {
  chooseSubjects = false
  /** The first one's last classes are over: from then on the API's current semester is the second. */
  firstIsOver = false
  /** Null until its timetable is there. */
  coming: 'needsGroup' | 'needsSubjects' | 'settled' | null = null
  /** The notification that asks for the coming semester's subjects has come. */
  notice = false
  /** The subjects chosen, of either semester. */
  readonly chosen = new Map<string, string | null>()
  /** Semesters whose subjects step was saved. */
  readonly answered: string[] = []
  readonly here = [optional(1, 'Robotics', 1)]
  readonly there = [optional(2, 'Optical systems', 1), optional(3, 'Cloud computing', 2)]

  /** The second as the current one; its weeks begin on 22 February. */
  readonly second: Schemas['SemesterResponse'] = {
    ...data.semester,
    id: SEMESTER_2,
    number: 2,
    weeks: data.semester.weeks.map(({ number }) => ({
      number,
      startsOn: new Date(Date.parse('2027-02-22') + (number - 1) * 7 * 86_400_000)
        .toISOString()
        .slice(0, 10),
    })),
    todayWeek: null,
  }

  get settings(): Schemas['StudentSettingsResponse'] {
    const { coming } = this
    if (this.firstIsOver)
      return {
        ...data.settings,
        studyGroup: coming === 'needsGroup' ? studyGroup : otherGroup,
        fromAnotherSemester: coming === 'needsGroup',
        suggestedGroup: coming === 'needsGroup' ? otherGroup : null,
        semesterId: SEMESTER_2,
        chooseSubjects: coming === 'needsSubjects',
        nextSemester: null,
      }
    return {
      ...data.settings,
      semesterId: data.semester.id,
      chooseSubjects: this.chooseSubjects,
      nextSemester: coming && {
        semesterId: SEMESTER_2,
        academicYear: '2026-2027',
        number: 2,
        startsOn: '2027-02-22',
        studyGroup: coming === 'needsGroup' ? null : otherGroup,
        pickGroupAgain: coming === 'needsGroup',
        suggestedGroup: coming === 'needsGroup' ? otherGroup : null,
        chooseSubjects: coming !== 'settled',
      },
    }
  }

  pickGroup(id: string) {
    if (id === otherGroup.id) this.coming = 'needsSubjects'
  }

  programmes(semesterId: string | null): Schemas['ProgrammeResponse'][] {
    const [programme] = data.programmes
    const group = semesterId === SEMESTER_2 ? otherGroup : studyGroup
    return [{ ...programme, years: [{ year: group.year, groups: [group] }] }]
  }

  choices = (groupId: string) => (groupId === otherGroup.id ? this.there : this.here)

  get subjects(): Schemas['StudentSubjectResponse'][] {
    return [...this.chosen].map(([subjectId, offeredSlotId]) => ({
      subjectId,
      name: [...this.here, ...this.there].find(({ id }) => id === subjectId)!.name,
      shortName: null,
      campusVirtualUrl: null,
      choice: 'optional',
      offeredSlotId,
      noLongerOffered: false,
      fromAnotherSemester: !this.here.some(({ id }) => id === subjectId),
      pickTimeAgain: false,
    }))
  }

  answer(semesterId: string) {
    this.answered.push(semesterId)
    if (semesterId === SEMESTER_2) this.coming = 'settled'
    else this.chooseSubjects = false
  }
}
