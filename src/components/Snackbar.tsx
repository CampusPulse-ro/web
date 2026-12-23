import { AnimatePresence, m } from 'motion/react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { springs } from '../design/motion'
import { Icon } from './Icon'
import { SnackbarContext, type Show, type SnackbarAction } from './snackbarContext'

interface Snack {
  text: string
  action?: SnackbarAction
  id: number
}

/**
 * Holds the one snackbar on screen (a new one replaces it). Wraps the app (App.tsx). One that stays
 * until the student acts (`persist`: a new version is ready) waits behind the others: it never
 * takes an Undo away, and comes back when they have gone.
 */
export function SnackbarProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [passing, setPassing] = useState<Snack | null>(null)
  const [standing, setStanding] = useState<Snack | null>(null)
  const snack = passing ?? standing
  const show = useCallback<Show>((text, action, options) => {
    const set = options?.persist ? setStanding : setPassing
    set({ text, action, id: Date.now() })
  }, [])
  const dismiss = () => (passing ? setPassing(null) : setStanding(null))

  useEffect(() => {
    if (!passing) return
    const timer = setTimeout(() => setPassing(null), passing.action ? 8000 : 4000)
    return () => clearTimeout(timer)
  }, [passing])

  return (
    <SnackbarContext.Provider value={show}>
      {children}
      <div
        className="cp-snackbar-host pointer-events-none fixed z-50 flex justify-center px-4"
        role="status"
        aria-live="polite"
      >
        <AnimatePresence>
          {snack && (
            <m.div
              key={snack.id}
              className="cp-snackbar pointer-events-auto w-120 max-w-full"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0, transition: springs.spatialFast }}
              exit={{ opacity: 0, transition: springs.effectsFast }}
            >
              <span className="flex-1 py-2 text-body-m">{snack.text}</span>
              {snack.action && (
                <button
                  type="button"
                  className="cp-btn cp-btn--text cp-state text-inverse-primary"
                  onClick={() => {
                    dismiss()
                    snack.action?.onClick()
                  }}
                >
                  {snack.action.label}
                </button>
              )}
              <button
                type="button"
                className="cp-icon-btn cp-state text-current"
                aria-label={t('common.dismiss')}
                onClick={dismiss}
              >
                <Icon name="close" size={20} />
              </button>
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </SnackbarContext.Provider>
  )
}
