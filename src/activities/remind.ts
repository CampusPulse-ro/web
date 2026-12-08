import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { queryClient } from '../api/queryClient'
import {
  unwatchActivity,
  watchActivity,
  watchRefusalOf,
  type CvWatchKind,
} from '../api/useCvWatches'
import { useSnackbar } from '../components/snackbarContext'

const OFF_KEY = 'campuspulse.remind.off'

/** Quizzes the student turned the reminder off for: the panel doesn't turn it on again by itself. */
export function turnedOff(cmid: number): boolean {
  try {
    return (JSON.parse(localStorage.getItem(OFF_KEY) ?? '[]') as number[]).includes(cmid)
  } catch {
    return false
  }
}

function rememberOff(cmid: number, off: boolean) {
  try {
    const list = (JSON.parse(localStorage.getItem(OFF_KEY) ?? '[]') as number[]).filter(
      (id) => id !== cmid,
    )
    localStorage.setItem(OFF_KEY, JSON.stringify(off ? [...list, cmid].slice(-200) : list))
  } catch {
    // Private mode: it may turn on again next time.
  }
}

/** Forgotten at sign-out with the rest of the device's data. */
export function forgetRemindOff() {
  try {
    localStorage.removeItem(OFF_KEY)
  } catch {
    // Nothing kept.
  }
}

/**
 * "Remind me" for one opening (api #100 watches): whether it's on (`watched`, from the activity's
 * own read, api #102; shown at once while it saves), and a setter that says a refusal plainly and
 * goes back. CampusPulse's own data: no Campus Virtual write, so no confirmation. `onOpen`: the
 * activity says it's open already, read it again.
 */
export function useRemind(cmid: number, kind: CvWatchKind, watched: boolean, onOpen?: () => void) {
  const { t } = useTranslation()
  const snack = useSnackbar()
  const [pending, setPending] = useState<boolean | null>(null)
  // Not disabled while it saves (that would drop the keyboard focus): a press meanwhile is ignored.
  const set = async (on: boolean, says?: { on: string; off: string }) => {
    if (pending !== null) return
    setPending(on)
    try {
      if (on) await watchActivity(cmid, kind)
      else await unwatchActivity(cmid, kind)
      rememberOff(cmid, !on)
      if (says) snack(on ? says.on : says.off)
    } catch (error) {
      const refusal = watchRefusalOf(error)
      snack(refusal ? t(`remind.refused.${refusal}`) : t('remind.failed'))
      if (refusal === 'open' || refusal === 'closed') {
        onOpen?.()
        void queryClient.invalidateQueries({ queryKey: ['campusVirtual', 'signups'] })
      }
    } finally {
      setPending(null)
    }
  }
  // A read saved before `watched` came (an older copy on this device) counts as not watched.
  return { on: pending ?? watched === true, busy: pending !== null, set }
}
