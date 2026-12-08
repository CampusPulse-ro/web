import { useTranslation } from 'react-i18next'
import { HtmlContent } from '../activities/assign/Intro'
import { CvNotice } from '../activities/CvNotice'
import { KIND_ICON, kindOf } from '../activities/kinds'
import { cmRef, gradesRef } from '../activities/refs'
import { cvProblemOf } from '../api/useCampusVirtualActivities'
import { useCvGrades, type CvGradeItem, type CvGrades } from '../api/useCvCourses'
import { useAuth } from '../auth'
import { Icon, type IconName } from '../components/Icon'
import { SavedDataNotice } from '../components/SavedDataNotice'
import { Skeleton } from '../components/Skeleton'
import { NothingSaved } from '../components/LoadStates'
import { waitingOffline } from '../api/queryState'
import { useWorkspace } from '../workspace/context'
import { useGradeFormat } from './format'

function iconOf(item: CvGradeItem): IconName {
  if (item.kind === 'manual') return 'edit'
  if (item.module) return KIND_ICON[kindOf(item.module)]
  return 'grade'
}

/** Graded items, the most recently graded first. */
function latestGraded(grades: CvGrades): CvGradeItem[] {
  return grades.categories
    .flatMap((category) => category.items)
    .filter((item) => item.value.grade !== null)
    .sort((a, b) => Date.parse(b.gradedAt ?? '0') - Date.parse(a.gradedAt ?? '0'))
}

/**
 * The side card (`courses-ux/02` §2.9): the four most recently graded items, "New" for those
 * graded or changed since the last visit, and See all grades (the `grades:` panel).
 */
export function GradesCard({ grades, courseId }: { grades: CvGrades; courseId: number }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const format = useGradeFormat()
  const latest = latestGraded(grades).slice(0, 4)
  return (
    <section aria-labelledby="grades-card" className="flex flex-col">
      <h2 id="grades-card" className="cp-section-title">
        {t('grades.title')}
      </h2>
      <ul className="cp-list">
        {latest.length === 0 && (
          <li className="cp-item text-body-m text-on-surface-variant">{t('grades.noneYet')}</li>
        )}
        {latest.map((item) => (
          <li key={item.id} className="cp-item">
            <span className="cp-item-body">
              <span className="line-clamp-2 text-body-m">{item.name}</span>
            </span>
            <span className="cp-item-trail flex-row items-center gap-2">
              {item.isNew && <span className="text-label-m text-primary">{t('course.new')}</span>}
              <span className="text-title-s tabular-nums">{format.grade(item.value)}</span>
            </span>
          </li>
        ))}
        <li>
          <button
            type="button"
            className="cp-item cp-state w-full text-left"
            data-panel-origin={gradesRef(courseId)}
            onClick={(event) => ws.open(gradesRef(courseId), event.currentTarget)}
          >
            <span className="cp-item-body text-label-l text-primary">{t('grades.seeAll')}</span>
            <span className="cp-item-trail text-primary">
              <Icon name="chevronRight" />
            </span>
          </button>
        </li>
      </ul>
    </section>
  )
}

/**
 * Every grade of a course (`courses-ux/02` §2.9): categories as headings with their subtotals,
 * items with their grade in the app's numbers, percentage, feedback (two lines, then More) and
 * "New"; an activity's row opens it. The course total comes last and quiet, with the caveat that
 * it may not count everything.
 */
export function GradeList({ grades, readOnly = false }: { grades: CvGrades; readOnly?: boolean }) {
  const { t } = useTranslation()
  const format = useGradeFormat()
  const categories = grades.categories.filter((category) => category.items.length > 0)
  return (
    <div className="flex flex-col">
      {categories.map((category) => (
        <section key={category.id} aria-label={category.name ?? t('grades.title')}>
          {category.name && (
            <h3 className="cp-section-title">
              <span>{category.name}</span>
              {category.total?.grade != null && (
                <span className="text-body-m font-normal text-on-surface-variant tabular-nums">
                  {format.grade(category.total)}
                </span>
              )}
            </h3>
          )}
          <ul className={`cp-list ${category.name ? '' : 'mt-2'}`}>
            {category.items.map((item) => (
              <GradeRow key={item.id} item={item} readOnly={readOnly} />
            ))}
          </ul>
        </section>
      ))}
      {grades.courseTotal && (
        <div className="mt-6 flex flex-col gap-1 px-1 text-on-surface-variant">
          <p className="m-0 flex items-baseline justify-between gap-4 text-body-l">
            <span>{t('grades.total')}</span>
            <span className="tabular-nums">
              {format.grade(grades.courseTotal) ?? t('grades.dash')}
            </span>
          </p>
          <p className="m-0 text-body-s">{t('grades.totalNote')}</p>
        </div>
      )}
    </div>
  )
}

function GradeRow({ item, readOnly }: { item: CvGradeItem; readOnly: boolean }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const format = useGradeFormat()
  const grade = format.grade(item.value)
  const percent = format.percent(item.value)
  const opens = !readOnly && item.cmid !== null
  const content = (
    <>
      <span className="cp-item-lead">
        <Icon name={iconOf(item)} />
      </span>
      <span className="cp-item-body">
        <span className="line-clamp-2 text-body-l">{item.name}</span>
        {grade === null && (
          <span className="text-body-m text-on-surface-variant">{t('grades.notYet')}</span>
        )}
      </span>
      <span className="cp-item-trail flex-row items-baseline gap-3">
        {item.isNew && <span className="text-label-m text-primary">{t('course.new')}</span>}
        {percent && <span className="text-body-s text-on-surface-variant">{percent}</span>}
        <span className={`text-title-s tabular-nums ${grade ? '' : 'text-on-surface-variant'}`}>
          {grade ?? t('grades.dash')}
        </span>
      </span>
    </>
  )
  return (
    <li>
      {opens ? (
        <button
          type="button"
          className="cp-item cp-state w-full text-left"
          data-panel-origin={cmRef(item.cmid ?? 0)}
          onClick={(event) => ws.open(cmRef(item.cmid ?? 0), event.currentTarget)}
        >
          {content}
        </button>
      ) : (
        <div className="cp-item">{content}</div>
      )}
      {item.feedbackHtml && (
        <div className="bg-surface-container pr-4 pb-3 pl-14">
          <p className="m-0 text-label-m text-on-surface-variant">{t('grades.feedback')}</p>
          <HtmlContent html={item.feedbackHtml} lines={2} className="text-body-m" />
        </div>
      )}
    </li>
  )
}

/** The `grades:` panel's body: the course's grades with their loading and connection states. */
export function GradesView({ courseId }: { courseId: number }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const linked = user?.uptLinked ?? false
  const grades = useCvGrades(courseId, linked)
  const problem = linked ? cvProblemOf(grades.error) : 'notLinked'
  if (linked && waitingOffline(grades)) return <NothingSaved />
  if (grades.isPending && linked)
    return (
      <div role="status" aria-label={t('grades.loading')} className="flex flex-col gap-2 py-2">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-14 rounded-t-lg-inc rounded-b-xs" />
        <Skeleton className="h-14 rounded-xs" />
        <Skeleton className="h-14 rounded-t-xs rounded-b-lg-inc" />
      </div>
    )
  return (
    <div className="flex flex-col gap-3">
      {problem ? (
        <CvNotice
          problem={problem}
          context="grades"
          savedAt={grades.data ? grades.dataUpdatedAt : null}
          onRetry={() => void grades.refetch()}
          retrying={grades.isFetching}
        />
      ) : (
        <SavedDataNotice query={grades} />
      )}
      {grades.data &&
        problem !== 'notConnected' &&
        (grades.data.available ? (
          <GradeList grades={grades.data} />
        ) : (
          <p className="m-0 text-body-l text-on-surface-variant">{t('grades.notShown')}</p>
        ))}
    </div>
  )
}
