import { describe, expect, it } from 'vitest'
import type { Cls } from '../timetable/model'
import { isOfCourse } from './classes'

const course = {
  id: 7,
  shortName: 'S1-L-AC-CTIEN4-O-STQ',
  fullName: 'Software testing and quality',
}
const cls = (subject: string, campusVirtualUrl: string | null = null) =>
  ({ o: { subject, subjectShort: subject, campusVirtualUrl } }) as unknown as Cls

describe('a class and its course', () => {
  it("go together by the subject's Campus Virtual link, whatever its name", () => {
    const link = 'https://cv.upt.ro/course/view.php?id='
    expect(isOfCourse(cls('SVV', `${link}7`), course, 'STQ')).toBe(true)
    expect(isOfCourse(cls('STQ', `${link}8`), course, 'STQ')).toBe(false)
    expect(
      isOfCourse(cls('SVV', 'https://cv.upt.ro/course/view.php?section=2&id=7'), course, null),
    ).toBe(true)
  })

  it('or by the code, whatever its case and punctuation', () => {
    expect(isOfCourse(cls('STQ'), course, 'stq')).toBe(true)
    expect(isOfCourse(cls('M.S.A.'), course, 'MSA')).toBe(true)
    expect(isOfCourse(cls('P-CAD'), course, 'PCAD')).toBe(true)
    expect(isOfCourse(cls('STQ'), course, 'SQ')).toBe(false)
    expect(isOfCourse(cls('STQ'), course, null)).toBe(false)
  })
})
