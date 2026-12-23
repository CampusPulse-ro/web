import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { NotificationBell } from '../notifications/NotificationBell'
import { Avatar } from './Avatar'
import { rememberOrigin } from './origin'

/** The account avatar at the end of the phone's top app bar (as in Google's apps): opens Profile,
 * which grows out of it. The notifications bell sits before it. */
export function AccountButton() {
  const { t } = useTranslation()
  const { user } = useAuth()
  return (
    <>
      <NotificationBell />
      <Link
        to="/profile"
        className="cp-icon-btn cp-state"
        aria-label={t('nav.profileAndSettings')}
        data-origin-key="profile"
        onClick={(event) => rememberOrigin(event.currentTarget)}
      >
        <Avatar user={user} size={32} />
      </Link>
    </>
  )
}
