import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap } from './client'

/** The leads the API accepts, in minutes before each class (api `ReminderSettings`). */
export const reminderLeads = [5, 10, 15, 30, 60] as const
export type ReminderLead = (typeof reminderLeads)[number]

export function isReminderLead(value: number | null | undefined): value is ReminderLead {
  return (reminderLeads as readonly number[]).includes(value ?? -1)
}

const remindersKey = ['me', 'reminders'] as const

/** `GET /me/reminders`: minutes before each class, or null when class reminders are off. */
export function useReminders() {
  return useQuery({
    queryKey: remindersKey,
    queryFn: async ({ signal }) => unwrap(await api.GET('/me/reminders', { signal })),
  })
}

/**
 * `PUT /me/reminders`: a lead in minutes, or null to turn them off. Shown at once and put back if
 * the API refuses it (`onFailed` says so).
 */
export function useSetReminders(onFailed?: (error: unknown) => void) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (minutesBefore: ReminderLead | null) =>
      unwrap(await api.PUT('/me/reminders', { body: { minutesBefore } })),
    onMutate: async (minutesBefore) => {
      await queryClient.cancelQueries({ queryKey: remindersKey })
      const before = queryClient.getQueryData<{ minutesBefore: number | null }>(remindersKey)
      queryClient.setQueryData(remindersKey, { minutesBefore })
      return { before }
    },
    onError: (error, _, context) => {
      if (context?.before) queryClient.setQueryData(remindersKey, context.before)
      onFailed?.(error)
    },
    onSuccess: (saved) => queryClient.setQueryData(remindersKey, saved),
  })
}
