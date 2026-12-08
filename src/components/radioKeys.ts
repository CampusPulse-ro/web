import type { KeyboardEvent } from 'react'

/**
 * A radio group's keys (#103): the arrows move to the next or previous choice and choose it, as
 * radios do; Tab enters and leaves the group at the chosen one (`radioTabIndex`). For groups of
 * `role="radio"` buttons that aren't a `Segmented`.
 */
export function radioKeyDown(event: KeyboardEvent<HTMLElement>) {
  moveRadio(event, true)
}

/** The same, moving focus only: for a list where choosing also closes it (Enter or Space chooses). */
export function radioFocusKeyDown(event: KeyboardEvent<HTMLElement>) {
  moveRadio(event, false)
}

function moveRadio(event: KeyboardEvent<HTMLElement>, choose: boolean) {
  const step =
    event.key === 'ArrowRight' || event.key === 'ArrowDown'
      ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? -1
        : 0
  if (!step) return
  const radios = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
  ].filter((radio) => !radio.disabled && radio.getAttribute('aria-disabled') !== 'true')
  const at = radios.indexOf(document.activeElement as HTMLButtonElement)
  if (at < 0) return
  event.preventDefault()
  const next = radios[(at + step + radios.length) % radios.length]
  next.focus()
  if (choose) next.click()
}

/** In the tab order: the chosen radio, or the first when none is chosen yet. */
export const radioTabIndex = (on: boolean, index: number, anyOn: boolean) =>
  on || (!anyOn && index === 0) ? 0 : -1
