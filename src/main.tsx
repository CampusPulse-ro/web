import { runRedirectBridge, urlCarriesAuthResponse } from './auth/bridge'
import { captureRedirect } from './campusVirtual/callback'

// A sign-in answer from Microsoft goes to MSAL's redirect bridge, not the app (see auth/bridge.ts).
// If the bridge can't use it, the app starts anyway and shows the sign-in screen.
async function start() {
  if (urlCarriesAuthResponse() && (await runRedirectBridge())) return
  // Campus Virtual's answer to a connect leaves the address before anything else runs: the token
  // in it is kept in memory only (campusVirtual/callback.ts).
  captureRedirect()
  // The saved language's texts start loading alongside the app, not after it (same chunks the
  // app asks for in src/i18n: fetched once).
  void preloadTexts()
  const { renderApp } = await import('./App')
  await renderApp()
}

function preloadTexts() {
  let language: string | null = null
  try {
    language = localStorage.getItem('campuspulse.language')
  } catch {
    // storage blocked: the default language
  }
  return (language === 'ro' ? import('./i18n/ro.json') : import('./i18n/en.json')).catch(
    () => undefined,
  )
}

void start()
