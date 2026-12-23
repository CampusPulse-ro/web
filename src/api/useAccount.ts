import { useMutation, useQuery } from '@tanstack/react-query'
import { renewAccess, updateUser } from '../auth/session'
import type { Language } from '../i18n'
import { api, ApiError, unwrap } from './client'
import { queryClient } from './queryClient'
import { campusVirtualKey, notConnected } from './useCampusVirtual'

/** `GET /me`, kept fresh on the account page (UPT may have been linked on another device). */
export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async ({ signal }) => {
      const me = unwrap(await api.GET('/me', { signal }))
      updateUser(me)
      return me
    },
  })
}

/** Re-reads the account and shows it everywhere (best effort: unreachable, it stays as it was). */
export async function refreshMe(): Promise<void> {
  try {
    updateUser(unwrap(await api.GET('/me')))
  } catch {
    // The next visit to the account page reads it again.
  }
}

/** `DELETE /me/identities/upt-microsoft`, then the account as it is now. The API deletes the
 * Campus Virtual connection with it (it was made as that UPT account). For a while after the
 * account's email changed it asks for a code first (`409 unlink-code-required`): with one, it is
 * `POST …/unlink/verify`. */
export function useUnlinkUpt() {
  return useMutation({
    mutationFn: async (code?: string) => {
      unwrap(
        code === undefined
          ? await api.DELETE('/me/identities/upt-microsoft')
          : await api.POST('/me/identities/upt-microsoft/unlink/verify', { body: { code } }),
      )
      queryClient.setQueryData(campusVirtualKey, notConnected)
      updateUser(unwrap(await api.GET('/me')))
    },
  })
}

/** `POST …/unlink/start`: a code to the address the account had before its email changed. */
export function useStartUnlinkUpt() {
  return useMutation({
    mutationFn: async (language: Language) =>
      unwrap(await api.POST('/me/identities/upt-microsoft/unlink/start', { body: { language } })),
  })
}

/** `POST /me/sessions/sign-out-others`: signs every other device out; how many there were. */
export function useSignOutOthers() {
  return useMutation({
    mutationFn: async () => {
      const ask = () => api.POST('/me/sessions/sign-out-others')
      let answer = await ask()
      if (new ApiError(answer.response.status, answer.error).type === 'session-unknown') {
        await renewAccess()
        answer = await ask()
      }
      return unwrap(answer).signedOut
    },
  })
}

/**
 * `DELETE /me`: the account and everything in it. The API ends its sessions too: the caller signs
 * this device out right after (`accountDeleted()`), once it has moved off any page that needs one.
 */
export function useDeleteAccount() {
  return useMutation({
    mutationFn: async () => {
      unwrap(await api.DELETE('/me'))
    },
  })
}

/** `POST /me/email/start`: emails a code to the address an account without one wants to add. */
export function useStartAddEmail() {
  return useMutation({
    mutationFn: async ({ email, language }: { email: string; language: Language }) =>
      unwrap(await api.POST('/me/email/start', { body: { email, language } })),
  })
}

/** `POST /me/email/verify`: adds the address with its code; the account as it is now (the caller
 * shows it with `updateUser` once its dialog has closed). */
export function useVerifyAddEmail() {
  return useMutation({
    mutationFn: async ({ email, code }: { email: string; code: string }) =>
      unwrap(await api.POST('/me/email/verify', { body: { email, code } })),
  })
}

/** `POST /me/email/change/start`: a code to the new address, and (no UPT linked) one to the current. */
export function useStartChangeEmail() {
  return useMutation({
    mutationFn: async ({ email, language }: { email: string; language: Language }) =>
      unwrap(await api.POST('/me/email/change/start', { body: { email, language } })),
  })
}

/** `POST /me/email/change/verify`: moves the account to the new address; the account as it is now
 * (the caller shows it with `updateUser` once its dialog has closed). */
export function useVerifyChangeEmail() {
  return useMutation({
    mutationFn: async (body: {
      email: string
      code: string
      currentCode?: string
      language: Language
    }) => unwrap(await api.POST('/me/email/change/verify', { body })),
  })
}
