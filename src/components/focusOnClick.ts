/**
 * Safari gives a button no focus when it is clicked, as other browsers do: the focus is then nowhere,
 * so a dialog has nothing to give it back to and the keyboard starts from the top of the page. This
 * gives it to what was clicked, before anything hears of the click.
 */
export function focusOnClick() {
  window.addEventListener('click', giveFocus, { capture: true })
}

const CONTROLS = 'button, a[href], summary, input, [role="button"], [tabindex]'

export function giveFocus({ target, detail }: Pick<MouseEvent, 'target' | 'detail'>) {
  // From the keyboard or a script: the focus is where it should be.
  if (detail === 0 || !(target instanceof HTMLElement || target instanceof SVGElement)) return
  const control = target.closest<HTMLElement>(CONTROLS)
  const active = document.activeElement
  // Only from around the control (the page, a dialog). A text field that kept the focus keeps it, and
  // a link inside a text being written isn't a control.
  if (!control || control.isContentEditable || active === control || !active?.contains(control))
    return
  control.focus({ preventScroll: true })
}
