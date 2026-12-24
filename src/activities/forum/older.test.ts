import { expect, it } from 'vitest'
import { hasOlder } from './older'

const of = (...counts: number[]) =>
  counts.flatMap((count, courseId) => Array.from({ length: count }, () => ({ courseId })))

it('says whether there are older announcements: the API, or a copy that stops at a limit', () => {
  expect(hasOlder({ hasOlder: false, items: of(50) })).toBe(false)
  expect(hasOlder({ hasOlder: true, items: of(1) })).toBe(true)
  expect(hasOlder({ items: of(19, 19) })).toBe(false)
  expect(hasOlder({ items: of(3, 20) })).toBe(true)
  expect(hasOlder({ items: of(10, 10, 10, 10, 10) })).toBe(true)
})
