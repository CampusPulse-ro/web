import { useTranslation } from 'react-i18next'
import type { IconName } from '../components/Icon'
import type { CourseRef } from './courseLook'
import type { PanelInfo } from './info'
import { FILE_TYPE_ICON, fileTypeOf } from '../courses/model'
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
    case 'file': {
      const type = fileTypeOf(info.file?.name ?? info.title, info.file?.mimeType)
      return { kind: t(`course.fileType.${type}`), icon: FILE_TYPE_ICON[type], course: info.course }
    }
    case 'grades':
      return {
        kind: info.course?.fullName ?? t('grades.title'),
        icon: 'grade',
        course: info.course,
      }
    case 'news':
      return {
        kind: info.course?.fullName ?? t('news.kind'),
        icon: 'campaign',
        course: info.course,
      }
    case 'conv':
      return {
        kind:
          info.conversationKind === 'group'
            ? t('msg.kind.group')
            : info.conversationKind === 'self'
              ? t('msg.kind.self')
              : t('msg.kind.private'),
        icon: 'chat',
        course: null,
      }
    case 'dm':
      return { kind: t('msg.kind.private'), icon: 'chat', course: null }
    case 'discussion':
      return { kind: t('forum.discussion'), icon: 'forum', course: null }
    case 'notifications':
      return { kind: t('notif.title'), icon: 'notifications', course: null }
    case 'cv':
      return {
        kind: t(`activity.kind.${info.activity}`),
        icon: KIND_ICON[info.activity],
        course: info.course,
      }
  }
}
