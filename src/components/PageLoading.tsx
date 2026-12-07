import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LoadingIndicator } from './Shape'

/**
 * What a page shows while its code is still on its way (pages load on demand, `App.tsx`):
 * nothing for the first 300 ms (usually all it takes, and the pages are fetched ahead in idle
 * time), then M3's loading indicator.
 */
export function PageLoading() {
  const { t } = useTranslation()
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(true), 300)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <div className="flex min-h-[60dvh] items-center justify-center">
      {shown && <LoadingIndicator label={t('pageLoading')} />}
    </div>
  )
}
