import { createContext, useContext } from 'react'

/** A snackbar's one action (M3), e.g. Undo. */
export interface SnackbarAction {
  label: string
  onClick: () => void
}

/** `persist`: stays until the student acts on it or dismisses it (a new version to reload). */
export type Show = (text: string, action?: SnackbarAction, options?: { persist?: boolean }) => void

export const SnackbarContext = createContext<Show>(() => undefined)

/** Shows a short confirmation at the bottom ("Marked as done"), with an optional action (Undo);
 * gone after 4 s, or 8 s with an action. */
export function useSnackbar() {
  return useContext(SnackbarContext)
}
