import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

/**
 * The open class lives in the address (`?class=<key>`), pushed as a history entry, so Back closes
 * the panel and a link opens it.
 */
export function useClassParam() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const key = params.get('class')
  const pushed = (location.state as { classPanel?: boolean } | null)?.classPanel === true
  const open = (next: string) => {
    const search = new URLSearchParams(location.search)
    search.set('class', next)
    navigate({ search: `?${search}` }, { state: { classPanel: true } })
  }
  const close = () => {
    if (pushed) navigate(-1)
    else {
      const search = new URLSearchParams(location.search)
      search.delete('class')
      const rest = search.toString()
      navigate({ search: rest ? `?${rest}` : '' }, { replace: true })
    }
  }
  return [key, open, close] as const
}
