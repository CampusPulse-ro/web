import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from './client'
import { fetchCvCourseList, readCoursesFresh } from './useCvCourses'

const asked: unknown[] = []
let answer: () => Promise<unknown>
beforeEach(() => {
  asked.length = 0
  answer = () => Promise.resolve({ data: { groups: [] }, response: new Response() })
  vi.spyOn(api, 'GET').mockImplementation(((_path: string, { params }: { params: object }) => {
    asked.push((params as { query: object }).query)
    return answer()
  }) as never)
})
afterEach(() => void vi.restoreAllMocks())

const kept = { fresh: false }
const own = {}

it('takes the API’s copy when a page only opens', async () => {
  await fetchCvCourseList()
  await fetchCvCourseList()
  expect(asked).toEqual([kept, kept])
})

it('asks Campus Virtual itself once when it is asked for, and after a failure', async () => {
  readCoursesFresh()
  await fetchCvCourseList()
  await fetchCvCourseList()
  expect(asked).toEqual([own, kept])

  answer = () => Promise.reject(new TypeError('Failed to fetch'))
  await expect(fetchCvCourseList()).rejects.toThrow()
  answer = () => Promise.resolve({ data: { groups: [] }, response: new Response() })
  await fetchCvCourseList()
  await fetchCvCourseList()
  expect(asked.slice(2)).toEqual([kept, own, kept])
})
