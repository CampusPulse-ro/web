import { createContext, useContext } from 'react'

/** A snackbar's one action (M3), e.g. Undo. */
export interface SnackbarAction {
  label: string
  onClick: () => void
}

export type Show = (text: string, action?: SnackbarAction) => void

export const SnackbarContext = createContext<Show>(() => undefined)

/** Shows a short confirmation at the bottom ("Marked as done"), with an optional action (Undo);
 * gone after 4 s, or 8 s with an action. */
export function useSnackbar() {
  return useContext(SnackbarContext)
}
