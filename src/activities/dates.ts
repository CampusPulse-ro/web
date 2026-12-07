/** "Mon 14 Dec, 23:59" ("lun. 14 dec., 23:59"): a deadline's exact date and time. */
export const dateTimeOptions: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
}
