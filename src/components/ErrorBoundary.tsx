import { onlineManager } from '@tanstack/react-query'
import { Component, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { forgetSavedCache } from '../api/savedCache'
import { isLoadError, reloadApp } from '../pwa/recover'
import { Button } from './Button'
import { EmptyState } from './EmptyState'

interface Props {
  children: ReactNode
  /** `app`: the whole screen; `page`: in the page's place, the navigation stays; `panel`: inside
   * a panel. */
  scope: 'app' | 'page' | 'panel'
  /** A new value clears the error (the page's address: another page gets its own chance). */
  resetKey?: unknown
}

/**
 * What a part of the app throws while drawing stays in that part (#139): without it, one page
 * whose code didn't load (an open tab after a deploy) took the whole app down to a blank screen.
 * It says what happened and offers Reload, which gets past wrong copies of the app's files.
 */
export class ErrorBoundary extends Component<Props, { error: unknown; key: unknown }> {
  state = { error: null as unknown, key: this.props.resetKey }

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error('Unknown error') }
  }

  static getDerivedStateFromProps(props: Props, state: { error: unknown; key: unknown }) {
    return props.resetKey === state.key ? null : { error: null, key: props.resetKey }
  }

  render() {
    if (this.state.error === null) return this.props.children
    return <Failure error={this.state.error} scope={this.props.scope} />
  }
}

/** Reloads. When it was a bug and not a file that didn't load, the saved data may be what it fails
 * on: it is loaded anew then, unless there is no connection to do that with. */
function reload(error: unknown) {
  if (!isLoadError(error) && onlineManager.isOnline()) forgetSavedCache()
  reloadApp(error)
}

function Failure({ error, scope }: { error: unknown; scope: Props['scope'] }) {
  const { t } = useTranslation()
  const load = isLoadError(error)
  const content = (
    <EmptyState
      icon={load ? 'cloudOff' : 'error'}
      shape="softBurst"
      headingLevel={scope === 'app' ? 'h1' : 'h2'}
      title={load ? t('recover.loadTitle') : t('recover.errorTitle')}
      action={
        <Button icon="refresh" onClick={() => reload(error)}>
          {t('recover.reload')}
        </Button>
      }
    >
      {load ? t('recover.loadBody') : t('recover.errorBody')}
    </EmptyState>
  )
  return (
    <div
      role="alert"
      className={
        scope === 'app'
          ? 'flex min-h-dvh items-center justify-center px-4'
          : scope === 'page'
            ? 'px-4 py-16'
            : 'py-8'
      }
    >
      {content}
    </div>
  )
}
