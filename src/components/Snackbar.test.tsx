import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SnackbarProvider } from './Snackbar'
import { useSnackbar, type Show } from './snackbarContext'

let show: Show
let unmount: () => void
function Page() {
  const snack = useSnackbar()
  useEffect(() => {
    show = snack
  }, [snack])
  return null
}
const said = () => document.querySelector('[role=status]')?.textContent
const press = (name: string) =>
  act(() => {
    const buttons = [...document.querySelectorAll('button')]
    buttons.find((button) => button.textContent === name)?.click()
  })
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(() =>
    root.render(
      <SnackbarProvider>
        <Page />
      </SnackbarProvider>,
    ),
  )
  unmount = () => act(() => root.unmount())
})
afterEach(() => {
  unmount()
  document.body.replaceChildren()
  vi.useRealTimers()
})

const ready = () => show('New version', { label: 'Reload', onClick: () => {} }, { persist: true })

it('a notice that stays never takes an Undo away, and comes back after it', () => {
  const undo = vi.fn()
  act(() => show('Done', { label: 'Undo', onClick: undo }))
  act(ready)
  expect(said()).toContain('Undo')
  press('Undo')
  expect(undo).toHaveBeenCalledOnce()
  pass(500)
  expect(said()).toContain('New version')
})

it('a message shows over it and leaves by itself; the notice stays until it is answered', () => {
  act(ready)
  act(() => show('Saved'))
  pass(3900)
  expect(said()).toContain('Saved')
  pass(600)
  expect(said()).toContain('New version')
  pass(60_000)
  expect(said()).toContain('New version')
  press('Reload')
  pass(500)
  expect(said()).not.toContain('New version')
})
