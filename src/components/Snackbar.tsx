import { AnimatePresence, m } from 'motion/react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useWindowClass } from '../design/media'
import { springs } from '../design/motion'
import { Icon } from './Icon'
import { SnackbarContext, type Show, type SnackbarAction } from './snackbarContext'

/** Holds the one snackbar on screen (a new one replaces it). Wraps the app (App.tsx). */
export function SnackbarProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  const [snack, setSnack] = useState<{
    text: string
    action?: SnackbarAction
    id: number
  } | null>(null)
  const show = useCallback<Show>((text, action) => setSnack({ text, action, id: Date.now() }), [])

  useEffect(() => {
    if (!snack) return
    const timer = setTimeout(() => setSnack(null), snack.action ? 8000 : 4000)
    return () => clearTimeout(timer)
  }, [snack])

  return (
    <SnackbarContext.Provider value={show}>
      {children}
      <div
        className={`cp-snackbar-host pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4 ${
          compact ? 'bottom-24' : 'bottom-6'
        }`}
        role="status"
        aria-live="polite"
      >
        <AnimatePresence>
          {snack && (
            <m.div
              key={snack.id}
              className="cp-snackbar pointer-events-auto w-full max-w-120"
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
                    snack.action?.onClick()
                    setSnack(null)
                  }}
                >
                  {snack.action.label}
                </button>
              )}
              <button
                type="button"
                className="cp-icon-btn cp-state text-current"
                aria-label={t('common.dismiss')}
                onClick={() => setSnack(null)}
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
