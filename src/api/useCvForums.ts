import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { htmlToText } from '../activities/htmlText'
import { editableText, isEditMade, textToHtml } from '../activities/plainHtml'
import { api, sendForm, unwrap } from './client'
import { ONLY_WHEN_OPENED } from './comingBack'
import { afterWrite, sameWords } from './once'
import { useOnShow } from './onShow'
import { keptOnMount, readFresh, readKept } from './kept'
import { queryClient } from './queryClient'
import type { components } from './schema'

type Schemas = components['schemas']
export type CvForum = Schemas['CampusVirtualForum']
export type CvForumKind = Schemas['CampusVirtualForumKind']
export type CvDiscussionSummary = Schemas['CampusVirtualDiscussionSummary']
export type CvDiscussionPage = Schemas['CampusVirtualDiscussionPage']
export type CvDiscussion = Schemas['CampusVirtualDiscussion']
export type CvPost = Schemas['CampusVirtualPost']
export type CvAnnouncements = Schemas['CampusVirtualAnnouncements']
export type CvAnnouncement = Schemas['CampusVirtualAnnouncement']
export type CvChoice = Schemas['CampusVirtualChoice']
export type CvChoiceOption = Schemas['CampusVirtualChoiceOption']
export type CvSignup = Schemas['CampusVirtualSignup']
export type CvComments = Schemas['CampusVirtualComments']
export type CvComment = Schemas['CampusVirtualComment']

const root = 'campusVirtual'
export const cvForumKey = (cmid: number) => [root, 'forum', cmid] as const
export const cvDiscussionsKey = (cmid: number) => [root, 'forum', cmid, 'discussions'] as const
export const cvDiscussionKey = (id: number) => [root, 'discussion', id] as const
export const cvAnnouncementsKey = (courseId: number | null) =>
  [root, 'announcements', courseId] as const
export const cvChoiceKey = (cmid: number) => [root, 'choice', cmid] as const
export const cvSignupsKey = (courseId: number | null) => [root, 'signups', courseId] as const
export const cvCommentsKey = (courseId: number, assignmentId: number) =>
  [root, 'comments', courseId, assignmentId] as const

/** `GET /me/campus-virtual/forums/{cmid}`: kind, intro, what the student may do there. */
export function useCvForum(cmid: number, enabled = true) {
  return useQuery({
    queryKey: cvForumKey(cmid),
    enabled,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/forums/{cmid}', { params: { path: { cmid } }, signal }),
      ),
  })
}

/** A forum's discussions, 20 a page (pinned first, then by the latest post), paged in with Show more. */
export function useCvDiscussions(cmid: number, enabled = true) {
  return useInfiniteQuery({
    queryKey: cvDiscussionsKey(cmid),
    enabled,
    initialPageParam: 0,
    getNextPageParam: (last: CvDiscussionPage) => (last.more ? last.page + 1 : undefined),
    queryFn: async ({ pageParam, signal }): Promise<CvDiscussionPage> =>
      unwrap(
        await api.GET('/me/campus-virtual/forums/{cmid}/discussions', {
          params: { path: { cmid }, query: { page: pageParam } },
          signal,
        }),
      ),
  })
}

/**
 * `GET /me/campus-virtual/discussions/{id}`: its posts, oldest first. Opening it marks it read
 * (posts' `isNew` is what it was before), so the forum's and the feed's counts are read again. Only
 * while it is on show (`useOnShow`).
 */
export function useCvDiscussion(id: number, enabled = true) {
  const onShow = useOnShow()
  return useQuery({
    queryKey: cvDiscussionKey(id),
    enabled: enabled && onShow,
    ...ONLY_WHEN_OPENED,
    queryFn: async ({ signal }) => {
      const discussion = unwrap(
        await api.GET('/me/campus-virtual/discussions/{discussionId}', {
          params: { path: { discussionId: id } },
          signal,
        }),
      )
      if (discussion.newCount > 0) afterRead(discussion.forumCmid)
      return discussion
    },
  })
}

/** A post was made, but the discussion couldn't be read again: it is loaded. */
export function reloadDiscussion(id: number, forumCmid: number) {
  void queryClient.invalidateQueries({ queryKey: cvDiscussionKey(id) })
  afterRead(forumCmid)
}

/** Counts that change once a discussion was read or written to. */
export function afterRead(forumCmid: number) {
  void queryClient.invalidateQueries({ queryKey: cvDiscussionsKey(forumCmid) })
  void queryClient.invalidateQueries({ queryKey: [root, 'announcements'] })
  void queryClient.invalidateQueries({ queryKey: [root, 'courseList'] })
}

/** The API's copy of the announcements is mostly its poller's: one older than this is shown, and read
 * again behind it. */
const OLD_NEWS_MS = 15 * 60_000

/** `GET /me/campus-virtual/announcements?course=`: the news forums, newest first. */
export function useCvAnnouncements(courseId: number | null, enabled = true) {
  const queryKey = cvAnnouncementsKey(courseId)
  const list = `announcements ${courseId}`
  return useQuery({
    queryKey,
    enabled,
    staleTime: 60_000,
    refetchOnMount: keptOnMount(list),
    queryFn: async ({ signal }) => {
      let isCopy = false
      const feed = await readKept(list, signal, async (query) => {
        isCopy = query.fresh === false
        return unwrap(
          await api.GET('/me/campus-virtual/announcements', {
            params: { query: { course: courseId ?? undefined, ...query } },
            signal,
          }),
        )
      })
      if (isCopy && Date.now() - Date.parse(feed.asOf) > OLD_NEWS_MS)
        window.setTimeout(() => {
          readFresh(list)
          void queryClient.refetchQueries({ queryKey, exact: true })
        })
      return feed
    },
  })
}

/** "Mark all as read" (of one course, or every one): answers the feed with nothing new. */
export async function markAnnouncementsRead(courseId: number | null) {
  const feed = afterWrite(
    await api.POST('/me/campus-virtual/announcements/read', {
      params: { query: { course: courseId ?? undefined } },
    }),
    () => undefined, // Below, with the others.
  )
  if (feed) queryClient.setQueryData(cvAnnouncementsKey(courseId), feed)
  void queryClient.invalidateQueries({ queryKey: [root, 'announcements'] })
  void queryClient.invalidateQueries({ queryKey: [root, 'courseList'] })
  return feed
}

/** A new discussion or a reply: the fields, then one file part per attachment. */
export interface PostDraft {
  subject?: string
  message: string
  groupId?: number | null
  files: File[]
}

function formOf(draft: PostDraft): FormData {
  const form = new FormData()
  if (draft.subject !== undefined) form.append('subject', draft.subject)
  form.append('message', textToHtml(draft.message))
  if (draft.groupId) form.append('groupId', String(draft.groupId))
  if (draft.files.length) {
    form.append(
      'files',
      JSON.stringify(draft.files.map((file) => ({ name: file.name, bytes: file.size }))),
    )
    for (const file of draft.files) form.append('file', file, file.name)
  }
  return form
}

/** A discussion read now (it is marked read: only for what the student has just posted in). */
async function readDiscussion(id: number): Promise<CvDiscussion> {
  const discussion = unwrap(
    await api.GET('/me/campus-virtual/discussions/{discussionId}', {
      params: { path: { discussionId: id } },
    }),
  )
  queryClient.setQueryData(cvDiscussionKey(id), discussion)
  return discussion
}

/**
 * The reply the student sent to `parentId`, by its place and its words: another of their own may be
 * new there too (an older copy on the page, another try). `known`: the posts there were before.
 */
export const replyIn = (
  discussion: CvDiscussion,
  { parentId, message, known }: { parentId: number; message: string; known: number[] },
) =>
  discussion.posts.find(
    (post) =>
      post.own &&
      !known.includes(post.id) &&
      post.parentId === parentId &&
      sameWords(htmlToText(post.html), message),
  )

/** Whether a reply that got no answer is there after all: the discussion with it. */
export async function findReply(id: number, reply: Parameters<typeof replyIn>[1]) {
  const discussion = await readDiscussion(id)
  return replyIn(discussion, reply) ? discussion : null
}

/** Whether an edit that got no answer was made after all: the discussion with it. Throws when it
 * can't be told. */
export async function findEdit(id: number, edited: CvPost, message: string) {
  const discussion = await readDiscussion(id)
  const post = discussion.posts.find((item) => item.id === edited.id)
  if (!post) return null
  const made = isEditMade(editableText(post.html), editableText(edited.html), message)
  if (made === null) throw new Error('Not to be told from the text')
  return made ? discussion : null
}

/** Campus Virtual's clock may be a little behind our server's. */
const CLOCKS_APART = 2 * 60_000

/**
 * The student's own discussion with this subject and text, started since `since` (`serverNow`): did one that
 * got no answer arrive? The list doesn't say whose they are, so the ones that could be it are read.
 */
export async function findDiscussion(cmid: number, draft: PostDraft, since: number) {
  const page = unwrap(
    await api.GET('/me/campus-virtual/forums/{cmid}/discussions', {
      params: { path: { cmid }, query: { page: 0 } },
    }),
  )
  for (const { id, name, createdAt } of page.discussions) {
    if (!sameWords(name, draft.subject ?? '')) continue
    if (createdAt === null || Date.parse(createdAt) < since - CLOCKS_APART) continue
    const discussion = await readDiscussion(id)
    const first = discussion.posts[0]
    if (first?.own && sameWords(htmlToText(first.html), draft.message)) {
      afterRead(cmid)
      return discussion
    }
  }
  return null
}

/** Starts a discussion (checked by the API first); answers it, read again. */
export async function startDiscussion(
  cmid: number,
  draft: PostDraft,
  onProgress?: (share: number) => void,
) {
  const discussion = await sendForm<CvDiscussion>(
    'POST',
    `/me/campus-virtual/forums/${cmid}/discussions`,
    formOf(draft),
    {
      onProgress: ({ loaded, total }) => onProgress?.(total ? loaded / total : 0),
    },
  )
  queryClient.setQueryData(cvDiscussionKey(discussion.id), discussion)
  afterRead(cmid)
  return discussion
}

/** Replies to a post; answers the discussion, read again. */
export async function replyTo(
  postId: number,
  draft: PostDraft,
  onProgress?: (share: number) => void,
) {
  const discussion = await sendForm<CvDiscussion>(
    'POST',
    `/me/campus-virtual/posts/${postId}/replies`,
    formOf(draft),
    {
      onProgress: ({ loaded, total }) => onProgress?.(total ? loaded / total : 0),
    },
  )
  queryClient.setQueryData(cvDiscussionKey(discussion.id), discussion)
  afterRead(discussion.forumCmid)
  return discussion
}

/** Edits one of the student's posts while Moodle allows it. */
export async function editPost(postId: number, message: string, subject?: string) {
  const discussion = unwrap(
    await api.PATCH('/me/campus-virtual/posts/{postId}', {
      params: { path: { postId } },
      body: { message: textToHtml(message), subject: subject ?? null },
    }),
  )
  queryClient.setQueryData(cvDiscussionKey(discussion.id), discussion)
  return discussion
}

/** Deletes one of the student's posts (a discussion's first post takes the discussion with it). Null:
 * it is deleted, and the discussion is being loaded again. */
export async function deletePost(postId: number, discussionId: number, forumCmid: number) {
  const answer = afterWrite(
    await api.DELETE('/me/campus-virtual/posts/{postId}', { params: { path: { postId } } }),
    () => reloadDiscussion(discussionId, forumCmid),
  )
  if (!answer) return null
  if (answer.discussion) queryClient.setQueryData(cvDiscussionKey(discussionId), answer.discussion)
  else queryClient.removeQueries({ queryKey: cvDiscussionKey(discussionId) })
  afterRead(forumCmid)
  return answer
}

/**
 * `GET /me/campus-virtual/choices/{cmid}`: a choice or a group choice (lab slots), its options and
 * the student's answer. While it is open and on screen it is read again every 10 s (places go).
 */
export function useCvChoice(cmid: number, enabled = true) {
  return useQuery({
    queryKey: cvChoiceKey(cmid),
    enabled,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/choices/{cmid}', { params: { path: { cmid } }, signal }),
      ),
    refetchInterval: (query) =>
      query.state.data?.state === 'open' && document.visibilityState === 'visible' ? 10_000 : false,
  })
}

/** Answers a choice (joins a group); answers it read again. */
export async function answerChoice(cmid: number, optionIds: number[]) {
  const choice = afterWrite(
    await api.PUT('/me/campus-virtual/choices/{cmid}/answer', {
      params: { path: { cmid } },
      body: { optionIds },
    }),
    () => void queryClient.invalidateQueries({ queryKey: cvChoiceKey(cmid) }),
  )
  if (choice) queryClient.setQueryData(cvChoiceKey(cmid), choice)
  void queryClient.invalidateQueries({ queryKey: [root, 'signups'] })
}

/** Withdraws the answer (leaves the group). */
export async function withdrawChoice(cmid: number) {
  const choice = afterWrite(
    await api.DELETE('/me/campus-virtual/choices/{cmid}/answer', { params: { path: { cmid } } }),
    () => void queryClient.invalidateQueries({ queryKey: cvChoiceKey(cmid) }),
  )
  if (choice) queryClient.setQueryData(cvChoiceKey(cmid), choice)
  void queryClient.invalidateQueries({ queryKey: [root, 'signups'] })
}

/** `GET /me/campus-virtual/signups?course=`: open sign-ups first, then the upcoming ones. */
export function useCvSignups(courseId: number | null, enabled = true) {
  const list = `signups ${courseId}`
  return useQuery({
    queryKey: cvSignupsKey(courseId),
    enabled,
    staleTime: 60_000,
    refetchOnMount: keptOnMount(list),
    queryFn: ({ signal }) =>
      readKept(list, signal, async (query) =>
        unwrap(
          await api.GET('/me/campus-virtual/signups', {
            params: { query: { course: courseId ?? undefined, ...query } },
            signal,
          }),
        ),
      ),
  })
}

/** The comments on the student's submission (the channel to the teaching staff). */
export function useCvComments(courseId: number, assignmentId: number, enabled = true) {
  return useQuery({
    queryKey: cvCommentsKey(courseId, assignmentId),
    enabled,
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/me/campus-virtual/courses/{courseId}/assignments/{assignmentId}/comments', {
          params: { path: { courseId, assignmentId } },
          signal,
        }),
      ),
  })
}

/** The comment the student sent, if it is there after all: one of theirs with its words that wasn't
 * there before (`known`). */
export async function findComment(
  courseId: number,
  assignmentId: number,
  text: string,
  known: number[],
) {
  const comments = unwrap(
    await api.GET('/me/campus-virtual/courses/{courseId}/assignments/{assignmentId}/comments', {
      params: { path: { courseId, assignmentId } },
    }),
  )
  queryClient.setQueryData(cvCommentsKey(courseId, assignmentId), comments)
  return comments.comments.some(
    (comment) =>
      comment.own && !known.includes(comment.id) && sameWords(htmlToText(comment.html), text),
  )
    ? comments
    : null
}

export const reloadComments = (courseId: number, assignmentId: number) =>
  void queryClient.invalidateQueries({ queryKey: cvCommentsKey(courseId, assignmentId) })

export async function addComment(courseId: number, assignmentId: number, text: string) {
  const comments = unwrap(
    await api.POST('/me/campus-virtual/courses/{courseId}/assignments/{assignmentId}/comments', {
      params: { path: { courseId, assignmentId } },
      body: { text },
    }),
  )
  queryClient.setQueryData(cvCommentsKey(courseId, assignmentId), comments)
  return comments
}

export async function deleteComment(courseId: number, assignmentId: number, commentId: number) {
  const comments = afterWrite(
    await api.DELETE(
      '/me/campus-virtual/courses/{courseId}/assignments/{assignmentId}/comments/{commentId}',
      { params: { path: { courseId, assignmentId, commentId } } },
    ),
    () => reloadComments(courseId, assignmentId),
  )
  if (comments) queryClient.setQueryData(cvCommentsKey(courseId, assignmentId), comments)
}
