import { useTranslation } from 'react-i18next'
import type { IconName } from '../components/Icon'
import type { CourseRef } from './courseLook'
import type { PanelInfo } from './info'
import { KIND_ICON } from './kinds'

/**
 * What a panel's header, a shelf chip and a phone screen say a ref is: the kind in words, its
 * icon, and the course it belongs to (its chip). Before its info has loaded: a generic activity.
 */
export function usePanelHead(info: PanelInfo | null): {
  kind: string
  icon: IconName
  course: CourseRef | null
} {
  const { t } = useTranslation()
  if (!info) return { kind: '', icon: 'event', course: null }
  switch (info.kind) {
    case 'own':
      return { kind: t('activity.kind.own'), icon: 'checklist', course: null }
    case 'grades':
      return {
        kind: info.course?.fullName ?? t('grades.title'),
        icon: 'grade',
        course: info.course,
      }
    case 'cv':
      return {
        kind: t(`activity.kind.${info.activity}`),
        icon: KIND_ICON[info.activity],
        course: info.course,
      }
  }
}
