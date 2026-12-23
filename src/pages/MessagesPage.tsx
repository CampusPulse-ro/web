import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { CvNotice } from '../activities/CvNotice'
import { dmRef, isRef, parseRef, type PanelRef } from '../activities/refs'
import { useAuth } from '../auth'
import { AccountButton } from '../components/AccountButton'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { IconButton } from '../components/IconButton'
import { TwoPanes } from '../components/Pane'
import { TopAppBar } from '../components/TopAppBar'
import { useWindowClass } from '../design/media'
import { ConversationList } from '../messages/ConversationList'
import { ConversationView } from '../messages/ConversationView'
import { PeoplePicker } from '../messages/PeoplePicker'
import { canonicalRef } from '../messages/identity'
import { usePageArea, useWorkspace } from '../workspace/context'
import { PANE_TITLE, usePaneFocus } from '../workspace/usePaneFocus'

/**
 * Messages (`courses-ux/08`): the student's Campus Virtual conversations, a destination of its own
 * (Sebastian's decision). With room for two panes, the list and the conversation (`?c=<ref>`); ⋮ →
 * Open beside moves it into a workspace panel. Narrower, a row opens the conversation in place (a
 * panel, a side sheet, or a screen on the phone). New picks a person.
 */
export function MessagesPage() {
  const { t } = useTranslation()
  const { compact } = useWindowClass()
  const page = usePageArea()
  const ws = useWorkspace()
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [picking, setPicking] = useState(false)
  // Without a linked UPT account there is nothing to list or write to: one column with the notice,
  // no New, no empty conversation pane.
  const linked = user?.uptLinked ?? false
  const twoPanes = page.wide && !compact && linked
  const param = new URLSearchParams(location.search).get('c')
  const selected: PanelRef | null =
    twoPanes && param && isRef(param) && /^(conv|dm):/.test(param) ? canonicalRef(param) : null

  const select = (ref: PanelRef | null) => {
    const params = new URLSearchParams(window.location.search)
    if (ref) params.set('c', ref)
    else params.delete('c')
    const search = params.toString()
    navigate({ pathname: '/messages', search: search ? `?${search}` : '' }, { replace: true })
  }
  const pane = usePaneFocus(selected)
  const open = (ref: PanelRef, from: HTMLElement | null) => {
    if (twoPanes) {
      pane.opening(canonicalRef(ref))
      select(ref)
    } else ws.open(ref, from)
  }

  const newButton = (
    <Button variant="tonal" icon="editSquare" onClick={() => setPicking(true)}>
      {t('msg.new')}
    </Button>
  )
  const list = (
    <div className={twoPanes ? '' : compact ? '' : 'mx-auto w-full max-w-180 px-6'}>
      <title>{t('pageTitle', { page: t('msg.title') })}</title>
      <TopAppBar
        large={compact}
        title={t('msg.title')}
        actions={
          compact ? (
            <>
              {linked && (
                <IconButton
                  icon="editSquare"
                  label={t('msg.new')}
                  onClick={() => setPicking(true)}
                />
              )}
              <AccountButton />
            </>
          ) : linked ? (
            newButton
          ) : undefined
        }
      />
      <div className={`px-4 ${compact ? 'pb-24' : 'px-2 pb-10'}`}>
        {!linked ? (
          <CvNotice problem="notLinked" context="messages" />
        ) : (
          <ConversationList selected={selected} onOpen={open} onNew={() => setPicking(true)} />
        )}
      </div>
      <PeoplePicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(person) => {
          setPicking(false)
          open(dmRef(person.id), null)
        }}
      />
    </div>
  )
  const parsed = selected ? parseRef(selected) : null
  // One tree whether or not the conversation pane fits (#197): "Open beside" docks a panel, which can
  // take the room for two panes, and the list stays as it is.
  return (
    <TwoPanes side={list} single={!twoPanes}>
      {!twoPanes ? null : selected && parsed && (parsed.kind === 'conv' || parsed.kind === 'dm') ? (
        <div data-activity-frame="" className="flex min-h-full flex-col" onKeyDown={pane.onKeyDown}>
          <div className="cp-appbar">
            <span className="w-2" />
            <h2 className="m-0 min-w-0 flex-1 truncate px-2 text-title-m text-on-surface-variant">
              {t('msg.conversation')}
            </h2>
          </div>
          <div className="mx-auto flex w-full max-w-200 flex-1 flex-col px-8 pt-2 pb-10">
            <ConversationView
              key={selected}
              conversationId={parsed.kind === 'conv' ? parsed.id : undefined}
              userId={parsed.kind === 'dm' ? parsed.userId : undefined}
              frame="pane"
              titleId={PANE_TITLE}
              onGone={() => select(null)}
              // One menu for the conversation: Open beside joins the header's.
              onOpenBeside={() => {
                select(null)
                ws.open(selected)
              }}
            />
          </div>
        </div>
      ) : (
        <div className="flex h-full items-center justify-center p-8">
          <EmptyState icon="chat" title={t('msg.nothingSelected')}>
            {t('msg.nothingSelectedBody')}
          </EmptyState>
        </div>
      )}
    </TwoPanes>
  )
}
