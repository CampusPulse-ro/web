import { createContext, useContext } from 'react'

/** Where a connect starts: Profile, a screen's banner, the offer after a UPT sign-in or link, or
 * "Connect again" after a refusal. */
export type ConnectVia = 'profile' | 'notice' | 'afterUpt' | 'again'

export interface CampusVirtualConnectValue {
  /** This browser can receive Moodle's answer (desktop Chrome, Edge, Firefox). */
  supported: boolean
  /** Starts connecting: the first time in this browser (and after a UPT sign-in) a dialog explains
   * first; otherwise the tab goes straight to Campus Virtual. Comes back to `returnTo` (where the
   * student is, by default). */
  connect: (via: ConnectVia, returnTo?: string) => void
  /** The tab is on its way to Campus Virtual. */
  leaving: boolean
}

export const CampusVirtualConnectContext = createContext<CampusVirtualConnectValue>({
  supported: false,
  connect: () => undefined,
  leaving: false,
})

/** Connecting Campus Virtual, from anywhere in the app (`CampusVirtualConnectProvider`). */
export function useCampusVirtualConnect() {
  return useContext(CampusVirtualConnectContext)
}
