import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { queryClient } from '../api/queryClient'
import { campusVirtualKey, fetchCampusVirtual } from '../api/useCampusVirtual'
import { useAuth } from '../auth'
import { Button } from '../components/Button'
import { Modal, ModalActions } from '../components/Modal'
import { LoadingIndicator } from '../components/Shape'
import { useSnackbar } from '../components/snackbarContext'
import { Steps } from '../components/Steps'
import { answerWorkerReady, onAnswer } from './answerWorker'
import { pendingAttempt, startAttempt, takeAttempt } from './attempt'
import {
  browserFamily,
  canConnectHere,
  handlerOffered,
  registerHandler,
  setHandlerOffered,
} from './browser'
import {
  CampusVirtualConnectContext,
  useCampusVirtualConnect,
  type ConnectVia,
} from './connectContext'
import { clearConnectProblem } from './connectProblem'
import { callbackPath, launchUrl } from './launch'
import { offerStillFresh, settleOffer, useOfferPending } from './offer'

/** Which dialog is open: the explanation, the browser's question, the one step left after a UPT
 * sign-in (`asked`: the browser's question was put), the tab on its way, the connect that never
 * came back, or a browser that refused to register us. */
type Dialog =
  | { step: 'explain'; returnTo: string }
  | { step: 'allow'; returnTo: string }
  | { step: 'lastStep'; returnTo: string; asked: boolean }
  | { step: 'connecting' }
  | { step: 'notBack'; returnTo: string }
  | { step: 'cannot' }

/**
 * Connecting Campus Virtual (CampusPulse-ro/web#83), for the whole app: `useCampusVirtualConnect()`
 * starts it from anywhere, and the dialogs live here.
 *
 * The flow: CampusPulse registers itself for `web+campuspulse` links (the browser asks the student
 * once), then the tab goes to Campus Virtual's launch page, which answers with such a link; the
 * browser opens it on our callback route (`CampusVirtualCallbackPage`), where a worker takes it, so
 * that it doesn't stay in the browser's history (`answerWorker.ts`). The browser's question
 * can't be seen or awaited, and leaving the page dismisses it, so the first time in a browser a
 * dialog explains first, calls `registerProtocolHandler` from the student's click, and waits for
 * them to continue. Later connects skip the dialog (asking again changes nothing once allowed).
 *
 * Right after a UPT sign-in or link (`via: 'afterUpt'`) there is no question (#133): the student
 * has just said yes to their UPT account, so the tab goes on to Campus Virtual at once, saying so.
 * Only the first time in a browser does one dialog come first, for the browser's question.
 *
 * A tab that comes back without the answer (Back from Campus Virtual, or a browser that had nowhere
 * to send it because the question was refused or missed) still holds its attempt: this says so and
 * shows how to allow the links.
 */
export function CampusVirtualConnectProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const location = useLocation()
  const navigate = useNavigate()
  const [supported] = useState(canConnectHere)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [leaving, setLeaving] = useState(false)
  // Where the student is now: the default place to come back to.
  const here = useRef(location.pathname + location.search)
  useEffect(() => {
    here.current = location.pathname + location.search
  }, [location.pathname, location.search])

  useEffect(() => {
    const cameBack = (event?: PageTransitionEvent) => {
      // Restored from the back/forward cache: the tab isn't leaving any more, and what it showed
      // about the connection may be old (a connect may have finished in it meanwhile).
      setLeaving(false)
      setDialog((open) => (open?.step === 'connecting' ? null : open))
      if (event?.persisted) void queryClient.invalidateQueries({ queryKey: campusVirtualKey })
      if (window.location.pathname === callbackPath || !pendingAttempt()) return
      const attempt = takeAttempt()
      if (attempt) setDialog({ step: 'notBack', returnTo: attempt.returnTo })
    }
    cameBack()
    window.addEventListener('pageshow', cameBack)
    return () => window.removeEventListener('pageshow', cameBack)
  }, [])

  // Campus Virtual answered without showing anything in between: the callback page goes on with it.
  useEffect(
    () =>
      onAnswer(() => {
        setLeaving(false)
        setDialog(null)
        navigate(callbackPath, { replace: true })
      }),
    [navigate],
  )

  /** To Campus Virtual: a top-level navigation of this tab (a popup opened after an await is
   * blocked, and Moodle's answer must come back to this tab's sessionStorage). */
  const go = useCallback(
    (returnTo: string) => {
      registerHandler()
      const attempt = startAttempt(returnTo)
      if (!attempt) {
        setDialog(null)
        snack(t('campusVirtual.connect.storageBlocked'))
        return
      }
      clearConnectProblem()
      setLeaving(true)
      void answerWorkerReady().then(() => window.location.assign(launchUrl(attempt.passport)))
    },
    [snack, t],
  )

  const connect = useCallback(
    (via: ConnectVia, returnTo?: string) => {
      if (!supported) return
      const target = returnTo ?? here.current
      if (via === 'afterUpt') {
        if (handlerOffered()) {
          setDialog({ step: 'connecting' })
          go(target)
        } else setDialog({ step: 'lastStep', returnTo: target, asked: false })
      } else if (handlerOffered()) go(target)
      else setDialog({ step: 'explain', returnTo: target })
    },
    [supported, go],
  )

  /** After a UPT sign-in, the first time in this browser: put the browser's question (from this
   * click), then, once it's answered, go on. */
  const lastStep = (returnTo: string, asked: boolean) => {
    if (asked) {
      setDialog({ step: 'connecting' })
      return go(returnTo)
    }
    if (!registerHandler()) return setDialog({ step: 'cannot' })
    setHandlerOffered(true)
    setDialog({ step: 'lastStep', returnTo, asked: true })
  }

  /** The explanation was read: ask the browser (from this click), unless it asked before. */
  const askBrowser = (returnTo: string) => {
    if (handlerOffered()) return go(returnTo)
    if (!registerHandler()) return setDialog({ step: 'cannot' })
    setHandlerOffered(true)
    setDialog({ step: 'allow', returnTo })
  }

  const value = useMemo(() => ({ supported, connect, leaving }), [supported, connect, leaving])
  const close = () => setDialog(null)
  const kind = dialog?.step

  return (
    <CampusVirtualConnectContext.Provider value={value}>
      {children}
      <Modal
        open={dialog !== null}
        onClose={close}
        busy={leaving || kind === 'connecting'}
        variant="dialog"
        icon={kind && kind !== 'connecting' ? icons[kind] : undefined}
        title={kind && t(titles[kind])}
        description={kind && t(descriptions[kind])}
      >
        {dialog && (
          <Steps step={dialog.step} direction={1}>
            <DialogBody
              dialog={dialog}
              leaving={leaving}
              close={close}
              askBrowser={askBrowser}
              lastStep={lastStep}
              go={go}
              tryAgain={(returnTo) => {
                // Shows the browser's question again if it was dismissed (not if it was blocked).
                registerHandler()
                setHandlerOffered(true)
                setDialog({ step: 'allow', returnTo })
              }}
            />
          </Steps>
        )}
      </Modal>
    </CampusVirtualConnectContext.Provider>
  )
}

const icons = {
  explain: 'menuBook',
  allow: 'link',
  lastStep: 'link',
  notBack: 'linkOff',
  cannot: 'linkOff',
} as const

const titles = {
  explain: 'campusVirtual.connect.explainTitle',
  allow: 'campusVirtual.connect.allowTitle',
  lastStep: 'campusVirtual.connect.lastStepTitle',
  connecting: 'campusVirtual.callback.connecting',
  notBack: 'campusVirtual.connect.notBackTitle',
  cannot: 'campusVirtual.connect.cannotTitle',
} as const

const descriptions = {
  explain: 'campusVirtual.connect.explainBody',
  allow: 'campusVirtual.connect.allowIntro',
  lastStep: 'campusVirtual.connect.lastStepIntro',
  connecting: 'campusVirtual.connect.connectingBody',
  notBack: 'campusVirtual.connect.notBackBody',
  cannot: 'campusVirtual.unsupported',
} as const

/** The dialog's body and buttons for its step. */
function DialogBody({
  dialog,
  leaving,
  close,
  askBrowser,
  lastStep,
  go,
  tryAgain,
}: {
  dialog: Dialog
  leaving: boolean
  close: () => void
  askBrowser: (returnTo: string) => void
  lastStep: (returnTo: string, asked: boolean) => void
  go: (returnTo: string) => void
  tryAgain: (returnTo: string) => void
}) {
  const { t } = useTranslation()
  const family = browserFamily()
  const dismiss = (label: string) => (
    <Button variant="text" onClick={close} disabled={leaving}>
      {label}
    </Button>
  )

  switch (dialog.step) {
    case 'explain':
      return (
        <>
          <p className="m-0 text-body-s text-on-surface-variant">
            <Trans
              t={t}
              i18nKey="campusVirtual.connect.keptSafe"
              components={{
                privacy: <a href="/privacy" target="_blank" rel="noopener" className="cp-link" />,
              }}
            />
          </p>
          <ModalActions>
            {dismiss(t('campusVirtual.connect.notNow'))}
            <Button
              data-autofocus
              icon="link"
              loading={leaving}
              onClick={() => askBrowser(dialog.returnTo)}
            >
              {t('campusVirtual.connect.connect')}
            </Button>
          </ModalActions>
        </>
      )
    case 'lastStep':
      return (
        <>
          <ol className="m-0 flex list-decimal flex-col gap-2 pl-6 text-body-m text-on-surface">
            <li>{t(`campusVirtual.connect.lastStep.ask.${family}`)}</li>
            {family === 'firefox' && <li>{t('campusVirtual.connect.lastStep.openWith')}</li>}
            <li>{t('campusVirtual.connect.lastStep.then')}</li>
          </ol>
          {dialog.asked && (
            <p role="status" className="m-0 mt-4 text-body-m font-medium text-on-surface">
              {t(`campusVirtual.connect.lastStep.asked.${family}`)}
            </p>
          )}
          <ModalActions>
            <Button
              data-autofocus
              icon={dialog.asked ? 'arrowForward' : 'link'}
              loading={leaving}
              onClick={() => lastStep(dialog.returnTo, dialog.asked)}
            >
              {dialog.asked
                ? t('campusVirtual.connect.lastStep.continue')
                : t('campusVirtual.connect.lastStep.allow')}
            </Button>
          </ModalActions>
        </>
      )
    case 'connecting':
      return (
        <div className="flex justify-center" role="status">
          <LoadingIndicator label={t('campusVirtual.callback.connecting')} />
        </div>
      )
    case 'allow':
      return (
        <>
          <ol className="m-0 flex list-decimal flex-col gap-2 pl-6 text-body-m text-on-surface">
            <li>{t(`campusVirtual.connect.allow.${family}`)}</li>
            <li>{t('campusVirtual.connect.allowThen')}</li>
          </ol>
          <ModalActions>
            {dismiss(t('campusVirtual.connect.cancel'))}
            <Button data-autofocus loading={leaving} onClick={() => go(dialog.returnTo)}>
              {t('campusVirtual.connect.go')}
            </Button>
          </ModalActions>
        </>
      )
    case 'notBack':
      return (
        <>
          <ul className="m-0 flex list-disc flex-col gap-2 pl-6 text-body-m text-on-surface">
            <li>{t('campusVirtual.connect.notBack.allow')}</li>
            <li>{t(`campusVirtual.connect.notBack.blocked.${family}`)}</li>
            <li>{t('campusVirtual.connect.notBack.error')}</li>
          </ul>
          <ModalActions>
            {dismiss(t('campusVirtual.connect.close'))}
            <Button
              data-autofocus
              icon="refresh"
              loading={leaving}
              onClick={() => tryAgain(dialog.returnTo)}
            >
              {t('campusVirtual.connect.tryAgain')}
            </Button>
          </ModalActions>
        </>
      )
    case 'cannot':
      return (
        <ModalActions>
          <Button data-autofocus variant="text" onClick={close}>
            {t('campusVirtual.connect.close')}
          </Button>
        </ModalActions>
      )
  }
}

/**
 * Inside the app's frame: right after a "Continue with UPT" sign-in or a UPT link (`offer.ts`),
 * connects Campus Virtual when it isn't connected, while the Microsoft session is fresh (#133).
 * Asks the API first (not a saved copy), and stays quiet in a browser that can't connect.
 */
export function CampusVirtualOffer() {
  const pending = useOfferPending()
  const { user } = useAuth()
  const { supported, connect } = useCampusVirtualConnect()
  const userId = user?.id ?? null
  const linked = user?.uptLinked ?? false

  useEffect(() => {
    if (pending === null || userId === null) return
    if (!supported || !linked || !offerStillFresh(pending)) {
      settleOffer()
      return
    }
    let current = true
    fetchCampusVirtual()
      .then((status) => {
        if (!current) return
        settleOffer()
        if (status.status !== 'connected') connect('afterUpt')
      })
      .catch(() => {
        // Can't tell now: Profile and the Courses page show where it stands.
        if (current) settleOffer()
      })
    return () => {
      current = false
    }
  }, [pending, userId, linked, supported, connect])

  return null
}
