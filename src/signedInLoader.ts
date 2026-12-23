type SignedIn = typeof import('./signedIn')

let loaded: SignedIn | null = null

/** The signed-in app's chunk (`signedIn.ts`). */
export const signedInLoader = () => import('./signedIn').then((parts) => (loaded = parts))

/** Its parts once they are here: drawn at once then, without a frame of a loading state. */
export const signedInNow = () => loaded

/** Whether this start needs it: a session kept in this browser (`auth/session.ts`), and an address of
 * the app, not of the site around it. */
export function startsSignedIn(): boolean {
  if (/^\/(privacy|account-deletion|sign-in)?\/?$/.test(window.location.pathname)) return false
  try {
    return localStorage.getItem('campuspulse.session') !== null
  } catch {
    return false // storage blocked: no session is kept either
  }
}
