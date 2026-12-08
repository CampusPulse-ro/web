import type { IconName } from '../../components/Icon'

/** How a question went, as text, icon and colour (never colour alone, §6.8). */
export const STATE_LOOK: Record<string, { icon: IconName; tone: string }> = {
  correct: { icon: 'checkCircle', tone: 'text-success' },
  partial: { icon: 'checkCircle', tone: 'text-tertiary' },
  incorrect: { icon: 'close', tone: 'text-error' },
  needsGrading: { icon: 'hourglassTop', tone: 'text-on-surface-variant' },
  notAnswered: { icon: 'radioButtonUnchecked', tone: 'text-on-surface-variant' },
  answered: { icon: 'radioButtonChecked', tone: 'text-primary' },
  info: { icon: 'info', tone: 'text-on-surface-variant' },
}
