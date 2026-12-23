import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CourseAvatar } from '../activities/CourseAvatar'
import { useCourseLooks } from '../activities/courseLook'
import { useAuth } from '../auth'
import {
  useCvCourseList,
  useCvFileLinks,
  type CvCourseDetail,
  type CvStaffMember,
} from '../api/useCvCourses'
import { dmRef } from '../activities/refs'
import { usePerson } from '../api/useCvChat'
import { Button } from '../components/Button'
import { IconButton } from '../components/IconButton'
import { useWorkspace } from '../workspace/context'
import { Icon } from '../components/Icon'
import { Modal } from '../components/Modal'
import { coursePath } from './model'
import { siteOf, sortedStaff, useRoleText } from './people'

/** Chips in the header before "+N staff". */
const FIRST = 3

/** "AP" from "Ana Popescu". */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')

/** A person's photo through a short-lived link, or their initials on a neutral circle. */
function Photo({
  person,
  size,
  links,
}: {
  person: CvStaffMember
  size: number
  links?: Map<string, string>
}) {
  const url = person.photo ? links?.get(person.photo.fileId) : undefined
  return url ? (
    <img
      src={url}
      alt=""
      className="flex-none rounded-full object-cover"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      aria-hidden="true"
      className="grid flex-none place-items-center rounded-full bg-surface-container-highest font-medium text-on-surface-variant"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {initials(person.fullName)}
    </span>
  )
}

function usePhotos(staff: CvStaffMember[]) {
  return useCvFileLinks(staff.flatMap((person) => (person.photo ? [person.photo.fileId] : []))).data
}

/**
 * The staff chips under a course's name (`courses-ux/02` §2.5): photo, name and role from the
 * timetable, online when they show it; at most three, then "+N staff". A chip opens the person's
 * card.
 */
export function StaffChips({ course }: { course: CvCourseDetail }) {
  const { t } = useTranslation()
  const role = useRoleText()
  const staff = sortedStaff(course.staff)
  const photos = usePhotos(staff)
  const [all, setAll] = useState(false)
  const [person, setPerson] = useState<CvStaffMember | null>(null)
  if (staff.length === 0) return null
  const shown = all ? staff : staff.slice(0, FIRST)
  return (
    <>
      <ul
        aria-label={t('course.staff.label')}
        className="m-0 flex [scrollbar-width:none] list-none gap-2 overflow-x-auto p-0 py-1"
      >
        {shown.map((member) => (
          <li key={member.id} className="flex-none">
            <button
              type="button"
              className="cp-chip cp-state h-8 gap-2 pr-3 pl-1"
              aria-label={[member.fullName, role(member), member.online ? t('person.online') : null]
                .filter(Boolean)
                .join(', ')}
              onClick={() => setPerson(member)}
            >
              <Photo person={member} size={24} links={photos} />
              <span aria-hidden="true">{member.fullName}</span>
              <span aria-hidden="true" className="font-normal text-on-surface-variant">
                {role(member)}
              </span>
              {member.online && <span aria-hidden="true" className="size-2 rounded-full bg-live" />}
            </button>
          </li>
        ))}
        {!all && staff.length > FIRST && (
          <li className="flex-none">
            <button
              type="button"
              className="cp-chip cp-chip--dashed cp-state h-8"
              onClick={() => setAll(true)}
            >
              {t('course.staff.more', { count: staff.length - FIRST })}
            </button>
          </li>
        )}
      </ul>
      <PersonSheet
        person={person}
        course={course}
        onClose={() => setPerson(null)}
        photos={photos}
      />
    </>
  )
}

/** The side column's Staff card: the same people, each opening their card. */
export function StaffCard({ course }: { course: CvCourseDetail }) {
  const { t } = useTranslation()
  const ws = useWorkspace()
  const role = useRoleText()
  const staff = sortedStaff(course.staff)
  const photos = usePhotos(staff)
  const [person, setPerson] = useState<CvStaffMember | null>(null)
  if (staff.length === 0) return null
  return (
    <section aria-labelledby="staff-card" className="flex flex-col">
      <h2 id="staff-card" className="cp-section-title">
        {t('course.staff.title')}
      </h2>
      <ul className="cp-list">
        {staff.map((member) => (
          <li key={member.id} className="relative">
            <button
              type="button"
              className={`cp-item cp-state w-full text-left ${member.canMessage ? 'pr-28' : 'pr-16'}`}
              onClick={() => setPerson(member)}
            >
              <span className="cp-item-lead">
                <Photo person={member} size={40} links={photos} />
              </span>
              <span className="cp-item-body">
                <span className="truncate text-body-l">{member.fullName}</span>
                <span className="text-body-m text-on-surface-variant">{role(member)}</span>
              </span>
              {member.online && (
                <span className="cp-item-trail flex-row items-center gap-1.5 text-label-m">
                  <span aria-hidden="true" className="size-2 rounded-full bg-live" />
                  {t('person.online')}
                </span>
              )}
            </button>
            <StaffEmail id={String(member.id)} name={member.fullName} shift={member.canMessage} />
            {member.canMessage && (
              <IconButton
                icon="chat"
                label={t('person.messageNamed', { name: member.fullName })}
                className="absolute top-1/2 right-2 -translate-y-1/2"
                data-panel-origin={dmRef(String(member.id))}
                onClick={(event) => ws.open(dmRef(String(member.id)), event.currentTarget)}
              />
            )}
          </li>
        ))}
      </ul>
      <PersonSheet
        person={person}
        course={course}
        onClose={() => setPerson(null)}
        photos={photos}
      />
    </section>
  )
}

/**
 * A person's card (a side sheet; a bottom sheet on the phone): photo, role in this course,
 * online when they show it, how to reach them on Campus Virtual (messages there, or why not), and
 * the student's other courses they also teach.
 */
function PersonSheet({
  person,
  course,
  onClose,
  photos,
}: {
  person: CvStaffMember | null
  course: CvCourseDetail
  onClose: () => void
  photos?: Map<string, string>
}) {
  const { t } = useTranslation()
  const role = useRoleText()
  const ws = useWorkspace()
  const { user } = useAuth()
  const list = useCvCourseList(user?.uptLinked ?? false)
  const card = usePerson(person ? String(person.id) : null)
  const looks = useCourseLooks()
  const site = siteOf(course.cvUrl)
  const email = card.data?.email ?? null
  // Where the address came from, or both departments' staff pages when none was found.
  const pages = card.data?.staffPages ?? []
  const also = person
    ? (list.data?.groups ?? [])
        .filter((group) => group.kind !== 'past')
        .flatMap((group) => group.courses)
        .filter((other) => other.id !== course.id && other.staff.includes(person.fullName))
    : []
  return (
    // Titled with the person's name: the card (and screen readers, on opening) say whose it is.
    <Modal
      open={person !== null}
      onClose={onClose}
      title={person?.fullName ?? t('person.title')}
      variant="side"
    >
      {person && (
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-4">
            <Photo person={person} size={72} links={photos} />
            <div className="min-w-0">
              <p className="m-0 text-body-l text-on-surface-variant">
                {t('person.roleIn', {
                  role: role(person).toLocaleLowerCase(),
                  course: course.code.code ?? course.shortName,
                })}
              </p>
              {person.online && (
                <p className="m-0 mt-1 flex items-center gap-1.5 text-label-l">
                  <span aria-hidden="true" className="size-2 rounded-full bg-live" />
                  {t('person.online')}
                </p>
              )}
            </div>
          </div>
          {person.canMessage ? (
            <div className="flex flex-col items-start gap-2">
              <Button
                icon="chat"
                data-autofocus
                // It has focus when the card opens: the name says whose card this is (#103).
                aria-label={t('person.messageNamed', { name: person.fullName })}
                onClick={() => {
                  onClose()
                  ws.open(dmRef(String(person.id)))
                }}
              >
                {t('person.message')}
              </Button>
              {person.requiresContact && (
                <p className="m-0 text-body-s text-on-surface-variant">
                  {t('person.contactsOnly', { name: person.fullName })}
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-start gap-2">
              <p className="m-0 text-body-m">
                {person.requiresContact
                  ? t('person.contactsOnly', { name: person.fullName })
                  : t('person.cannotMessage', { name: person.fullName })}
              </p>
              <Button
                variant="tonal"
                icon="openInNew"
                onClick={() =>
                  window.open(
                    `${site}/user/profile.php?id=${person.id}`,
                    '_blank',
                    'noopener,noreferrer',
                  )
                }
              >
                {t('person.profileOnCv')}
              </Button>
            </div>
          )}
          {email ? (
            <div className="flex items-start gap-3">
              <Icon name="mail" className="mt-0.5 flex-none text-on-surface-variant" />
              <div className="min-w-0">
                <p className="m-0 text-label-l text-on-surface-variant">{t('person.email')}</p>
                <a href={`mailto:${email}`} className="cp-link text-body-l break-all">
                  {email}
                </a>
                <p className="m-0 text-body-s text-on-surface-variant">
                  {card.data?.emailSource === 'staffPage' && pages[0] ? (
                    <a
                      href={pages[0].url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cp-link"
                    >
                      {t('person.emailFromStaffPage', { page: pages[0].name })}
                    </a>
                  ) : card.data?.emailSource === 'courseText' ? (
                    t('person.emailFromCourse')
                  ) : (
                    t('person.emailFromProfile')
                  )}
                </p>
              </div>
            </div>
          ) : (
            pages.length > 0 && (
              <div className="flex items-start gap-3">
                <Icon name="mail" className="mt-0.5 flex-none text-on-surface-variant" />
                <div className="flex min-w-0 flex-col items-start gap-1">
                  <p className="m-0 text-body-m text-on-surface-variant">{t('person.noEmail')}</p>
                  {pages.map((page) => (
                    <a
                      key={page.url}
                      href={page.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cp-link flex items-center gap-1 text-body-m"
                    >
                      {page.name}
                      <Icon name="openInNew" size={16} />
                    </a>
                  ))}
                </div>
              </div>
            )
          )}
          {also.length > 0 && (
            <section aria-labelledby="person-also">
              <h3 id="person-also" className="cp-section-title">
                {t('person.alsoTeaches')}
              </h3>
              <ul className="cp-list">
                {also.map((other) => (
                  <li key={other.id}>
                    <Link to={coursePath(other.id)} onClick={onClose} className="cp-item cp-state">
                      <span className="cp-item-lead">
                        <CourseAvatar look={looks(other)} />
                      </span>
                      <span className="cp-item-body truncate text-body-l">{other.fullName}</span>
                      <span className="cp-item-trail text-on-surface-variant">
                        <Icon name="chevronRight" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Modal>
  )
}

/** A teacher's work address as a mail button on their row, once their card has one. */
function StaffEmail({ id, name, shift }: { id: string; name: string; shift: boolean }) {
  const { t } = useTranslation()
  const card = usePerson(id)
  const email = card.data?.email
  if (!email) return null
  return (
    <a
      href={`mailto:${email}`}
      aria-label={t('person.emailTo', { name })}
      title={email}
      className={`cp-icon-btn cp-state absolute top-1/2 -translate-y-1/2 ${shift ? 'right-14' : 'right-2'}`}
    >
      <Icon name="mail" />
    </a>
  )
}
