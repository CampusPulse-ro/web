import { onlineManager, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ONLY_WHEN_OPENED } from './comingBack'
import { queryClient } from './queryClient'

const MINUTE = 60_000
let stop = () => {}

/** Something on screen: how often it was read. */
async function onScreen(options: object = {}) {
  const read = vi.fn(() => Promise.resolve('it'))
  const observer = new QueryObserver(queryClient, { queryKey: ['x'], queryFn: read, ...options })
  stop = observer.subscribe(() => {})
  await vi.advanceTimersByTimeAsync(0)
  expect(read).toHaveBeenCalledTimes(1)
  return read
}
const after = (minutes: number) => vi.advanceTimersByTimeAsync(minutes * MINUTE)
const event = async (name: string) => {
  window.dispatchEvent(new Event(name))
  await vi.advanceTimersByTimeAsync(0)
}

beforeEach(() => {
  vi.useFakeTimers()
  queryClient.mount()
})
afterEach(() => {
  stop()
  queryClient.unmount()
  queryClient.clear()
  vi.useRealTimers()
})

it('reads what is old again when the tab is shown again', async () => {
  const read = await onScreen()
  await after(6)
  await event('visibilitychange')
  expect(read).toHaveBeenCalledTimes(2)
})

it('leaves what was just read alone', async () => {
  const read = await onScreen()
  await after(4)
  await event('visibilitychange')
  expect(read).toHaveBeenCalledTimes(1)
})

it('notices a window that stayed in sight too, not one left for a moment', async () => {
  const read = await onScreen()
  await after(10)
  await event('blur')
  await after(1)
  await event('focus')
  expect(read).toHaveBeenCalledTimes(1)
  await event('blur')
  await after(6)
  await event('focus')
  expect(read).toHaveBeenCalledTimes(2)
})

it('never repeats by itself a read that says the student has looked', async () => {
  const read = await onScreen(ONLY_WHEN_OPENED)
  await after(60)
  await event('visibilitychange')
  onlineManager.setOnline(false)
  onlineManager.setOnline(true)
  await after(0)
  expect(read).toHaveBeenCalledTimes(1)
})
